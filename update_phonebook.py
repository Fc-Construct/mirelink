#!/usr/bin/env python3
"""
update_phonebook.py
Automation script for Fc-Construct's MIRE Squiglink.

Treats data/phone_book.json as the curated source of truth:
1. Reads existing data/phone_book.json first, preserving all manual curation, ordering, and names.
2. Scans /data/ directory for headphone measurement files (supporting compact L1/R1 and spaced L 1/R 1).
3. Computes content-based fingerprints per prefix (ignoring comment headers) so renamed files
   (e.g. fixing a brand/model typo) are matched in-place without losing curated ordering or metadata.
4. Prunes any stale variants, models, or empty brands whose measurement files no longer exist in /data/.
5. For newly discovered measurement prefixes:
   - Matches to an existing model if it represents a new variant (e.g. glasses or pad variant).
   - Otherwise, adds a new model or brand cleanly.
6. Writes updates to data/phone_book.json, data/file_inventory.json, .phonebook_hashes.json,
   and mirrors data to public/data/.
"""

import os
import re
import json
import math
import shutil
import hashlib
from difflib import SequenceMatcher
from collections import defaultdict

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "data")
PUBLIC_DATA_DIR = os.path.join(BASE_DIR, "public", "data")
OUTPUT_FILE = os.path.join(DATA_DIR, "phone_book.json")
PUBLIC_OUTPUT_FILE = os.path.join(PUBLIC_DATA_DIR, "phone_book.json")
INVENTORY_FILE = os.path.join(DATA_DIR, "file_inventory.json")
FR_INDEX_FILE = os.path.join(DATA_DIR, "fr_index.json")
HASH_FILE = os.path.join(BASE_DIR, ".phonebook_hashes.json")
FR_INDEX_SCHEMA_VERSION = 1

# Known multi-word headphone brands for clean categorization of new discoveries
MULTIWORD_BRANDS = [
    "Audio Technica",
    "Dan Clark Audio",
    "Austrian Audio",
    "Meze Audio",
    "ZMF Headphones",
    "ArcTec Berlin",
    "HEDD Audio"
]


def parse_filename(filename):
    """
    Stems channel and seating number from the end of the filename.
    Supports both compact (e.g. ' L1', ' R2') and spaced (e.g. ' L 1', ' R 2', ' L', ' R').
    """
    if not filename.endswith(".txt"):
        return None

    stem = filename[:-4].strip()

    # Match channel and optional seating number at the end
    match = re.search(r"^(.*?)\s+([LR])\s*(\d*)$", stem, re.IGNORECASE)
    if not match:
        return None

    full_name = match.group(1).strip()
    channel = match.group(2).upper()
    seating = match.group(3)

    return {
        "full_file_prefix": full_name,
        "channel": channel,
        "seating": int(seating) if seating else 1
    }


def extract_brand_and_model(full_file_prefix, known_brands=None):
    """
    Extracts brand and model string.
    1. Checks if file starts with any brand already present in phone_book.json.
    2. Checks known multi-word brands list.
    3. Fallback: Splits on the first space.
    """
    candidate_brands = list(MULTIWORD_BRANDS)
    if known_brands:
        for b in known_brands:
            if b not in candidate_brands:
                candidate_brands.append(b)

    sorted_brands = sorted(candidate_brands, key=len, reverse=True)
    for brand in sorted_brands:
        if full_file_prefix.lower().startswith(brand.lower() + " ") or full_file_prefix.lower() == brand.lower():
            rest = full_file_prefix[len(brand):].strip()
            return brand, rest if rest else brand

    parts = full_file_prefix.split(" ", 1)
    if len(parts) == 2:
        return parts[0], parts[1]
    return full_file_prefix, full_file_prefix


def compute_file_data_hash(filepath):
    """
    Computes SHA-256 of numeric measurement lines (skipping '*' REW header lines)
    so header metadata edits alongside a rename do not change the fingerprint.
    Falls back to full file bytes if no numeric lines exist.
    """
    h = hashlib.sha256()
    has_data = False
    try:
        with open(filepath, "r", encoding="utf-8", errors="ignore") as f:
            for line in f:
                stripped = line.strip()
                if not stripped or stripped.startswith("*"):
                    continue
                h.update(stripped.encode("utf-8"))
                h.update(b"\n")
                has_data = True
        if has_data:
            return h.hexdigest()
        h = hashlib.sha256()
        with open(filepath, "rb") as f:
            for chunk in iter(lambda: f.read(65536), b""):
                h.update(chunk)
        return h.hexdigest()
    except OSError:
        return None


def compute_prefix_hash(file_entries):
    """
    Computes a combined deterministic SHA-256 signature for all channel/seating files
    belonging to a single measurement prefix.
    """
    parts = []
    for channel, seating, fpath in sorted(file_entries, key=lambda x: (x[0], x[1], os.path.basename(x[2]))):
        fhash = compute_file_data_hash(fpath)
        if fhash:
            parts.append(f"{channel}:{seating}:{fhash}")
    if not parts:
        return None
    return hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()


def load_previous_hashes():
    if not os.path.exists(HASH_FILE):
        return {}
    try:
        with open(HASH_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def write_json_if_changed(filepath, data):
    serialized = json.dumps(data, indent=2)
    if os.path.exists(filepath):
        try:
            with open(filepath, "r", encoding="utf-8") as f:
                if f.read() == serialized:
                    return False
        except OSError:
            pass
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    with open(filepath, "w", encoding="utf-8") as f:
        f.write(serialized)
    return True


def sync_data_to_public():
    if not os.path.exists(DATA_DIR):
        return

    os.makedirs(PUBLIC_DATA_DIR, exist_ok=True)

    for root, dirs, files in os.walk(DATA_DIR):
        rel_path = os.path.relpath(root, DATA_DIR)
        dest_dir = os.path.join(PUBLIC_DATA_DIR, rel_path) if rel_path != "." else PUBLIC_DATA_DIR
        os.makedirs(dest_dir, exist_ok=True)
        for f in files:
            src_file = os.path.join(root, f)
            dest_file = os.path.join(dest_dir, f)
            if not os.path.exists(dest_file) or os.path.getmtime(src_file) > os.path.getmtime(dest_file):
                shutil.copy2(src_file, dest_file)

    for root, dirs, files in os.walk(PUBLIC_DATA_DIR):
        rel_path = os.path.relpath(root, PUBLIC_DATA_DIR)
        src_dir = os.path.join(DATA_DIR, rel_path) if rel_path != "." else DATA_DIR
        for f in files:
            src_file = os.path.join(src_dir, f)
            if not os.path.exists(src_file):
                try:
                    os.remove(os.path.join(root, f))
                except OSError:
                    pass


def load_existing_phonebook():
    """
    Loads existing data/phone_book.json if available.
    Fails hard (raises RuntimeError) if the file exists but is malformed or invalid
    to prevent overwriting the curated source of truth with an empty list.
    """
    if os.path.exists(OUTPUT_FILE):
        try:
            with open(OUTPUT_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, list):
                    return data
                raise RuntimeError(f"Error: {OUTPUT_FILE} root structure must be a JSON list.")
        except Exception as e:
            if isinstance(e, RuntimeError):
                raise e
            raise RuntimeError(f"Error: Failed to parse existing {OUTPUT_FILE} as valid JSON: {e}")
    return []


def get_known_prefixes(phonebook):
    """
    Returns a set of all file prefixes already listed in the phonebook.
    """
    known = set()
    for brand_entry in phonebook:
        for phone in brand_entry.get("phones", []):
            f = phone.get("file")
            if isinstance(f, list):
                known.update(x for x in f if isinstance(x, str))
            elif isinstance(f, str):
                known.add(f)
    return known


def find_rename_matches(missing_prefixes, new_prefixes, prev_hashes, curr_hashes):
    """
    Matches missing prefixes to newly discovered prefixes when files were renamed.
    Pass 1: Exact unique content-hash match via .phonebook_hashes.json.
    Pass 2: Strict typo-similarity fallback (same word count, tiny length delta, mutual best >= 0.80)
            for renames occurring before hashes were recorded.
    """
    rename_map = {}
    remaining_missing = set(missing_prefixes)
    remaining_new = set(new_prefixes)

    # Pass 1: Unique content hash matches
    prev_hash_to_old = defaultdict(list)
    for old_p in remaining_missing:
        h = prev_hashes.get(old_p)
        if h:
            prev_hash_to_old[h].append(old_p)

    curr_hash_to_new = defaultdict(list)
    for new_p in remaining_new:
        h = curr_hashes.get(new_p)
        if h:
            curr_hash_to_new[h].append(new_p)

    for h, olds in prev_hash_to_old.items():
        news = curr_hash_to_new.get(h, [])
        if len(olds) == 1 and len(news) == 1:
            rename_map[olds[0]] = news[0]
            remaining_missing.discard(olds[0])
            remaining_new.discard(news[0])

    # Pass 2: Typo-similarity fallback for remaining unmatched entries
    if remaining_missing and remaining_new:
        candidates = []
        for old_p in sorted(remaining_missing):
            old_words = old_p.split()
            for new_p in sorted(remaining_new):
                new_words = new_p.split()
                if len(old_words) != len(new_words):
                    continue
                if abs(len(old_p) - len(new_p)) > 3:
                    continue
                ratio = SequenceMatcher(None, old_p.lower(), new_p.lower()).ratio()
                if ratio >= 0.80:
                    candidates.append((ratio, old_p, new_p))

        candidates.sort(reverse=True)
        for ratio, old_p, new_p in candidates:
            if old_p in remaining_missing and new_p in remaining_new:
                rename_map[old_p] = new_p
                remaining_missing.discard(old_p)
                remaining_new.discard(new_p)

    return rename_map


def natural_sort_key(text):
    """
    Sorts strings containing numbers naturally (e.g. 'ANC 50' before 'ANC 100').
    """
    return [int(tok) if tok.isdigit() else tok.lower() for tok in re.split(r"(\d+)", text or "")]


def decompose_variant_prefix(prefix):
    """
    Decomposes a full file prefix into (base_prefix, mode_label, is_glasses).
    Supports both '<Base> G (<Mode>)' and '<Base> (<Mode>) G' (as well as 'Glasses'),
    '<Base> (<Mode>)', and '<Base> G' / '<Base> Glasses'.
    """
    s = (prefix or "").strip()
    is_glasses = False
    mode_label = None

    # 1. Trailing G / Glasses token: e.g. '<Base> G' or '<Base> (<Mode>) G'
    g_tail = re.match(r"^(.*?)\s+\b(G|Glasses)\b$", s, re.IGNORECASE)
    if g_tail:
        is_glasses = True
        s = g_tail.group(1).strip()

    # 2. Trailing parenthesized mode: e.g. '<Base> (<Mode>)' or '<Base> G (<Mode>)'
    paren_tail = re.match(r"^(.*?)\s*\(([^)]+)\)$", s)
    if paren_tail:
        candidate_base = paren_tail.group(1).strip()
        raw_mode = paren_tail.group(2).strip()
        if candidate_base:
            s = candidate_base
            # Handle rare '(G)' / '(Glasses)' or '(<Mode> G)' inside parens
            if re.fullmatch(r"(G|Glasses)", raw_mode, re.IGNORECASE):
                is_glasses = True
            else:
                mode_g = re.match(r"^(.*?)\s+\b(G|Glasses)\b$", raw_mode, re.IGNORECASE)
                if mode_g and mode_g.group(1).strip():
                    is_glasses = True
                    mode_label = mode_g.group(1).strip()
                else:
                    mode_label = raw_mode

            # 3. G / Glasses token immediately before parens: e.g. '<Base> G (<Mode>)'
            g_before = re.match(r"^(.*?)\s+\b(G|Glasses)\b$", s, re.IGNORECASE)
            if g_before and g_before.group(1).strip():
                is_glasses = True
                s = g_before.group(1).strip()

    return s, mode_label, is_glasses


def format_variant_suffix(mode_label, is_glasses):
    """
    Formats normalized display suffix for phone_book.json:
      - Base stock: ""
      - Base glasses: "Glasses"
      - Mode: "(Mode)"
      - Mode + glasses: "(Mode) Glasses"
    """
    parts = []
    if mode_label:
        parts.append(f"({mode_label})")
    if is_glasses:
        parts.append("Glasses")
    return " ".join(parts)


def variant_sort_key(prefix, mode_label=None, is_glasses=None):
    """
    Deterministic ordering for model variants:
      1. Base (""), then Base Glasses ("Glasses")
      2. Each (Mode) sorted naturally, immediately followed by (Mode) Glasses
    """
    if mode_label is None and is_glasses is None:
        _, mode_label, is_glasses = decompose_variant_prefix(prefix)
    return (
        0 if not mode_label else 1,
        natural_sort_key(mode_label or ""),
        1 if is_glasses else 0,
        (prefix or "").lower()
    )


def apply_renames(phonebook, rename_map):
    """
    Applies detected prefix renames in place while preserving manual curation.
    Only updates brand/model display names when they previously matched the old
    auto-derived brand/model name (custom curated display names are left intact).
    """
    if not rename_map:
        return

    known_brands = [b.get("name", "") for b in phonebook if b.get("name")]
    # Also include target brand names from new prefixes so multi-word brands match cleanly
    brand_candidates = list(known_brands)
    for new_p in rename_map.values():
        b, _ = extract_brand_and_model(new_p, known_brands)
        if b not in brand_candidates:
            brand_candidates.append(b)

    phones_to_relocate = []  # (src_brand_entry, phone_entry, target_brand_name)

    for brand_entry in phonebook:
        old_brand_name = brand_entry.get("name", "")
        brand_targets = []

        for phone_entry in brand_entry.get("phones", []):
            files = phone_entry.get("file")
            is_list = isinstance(files, list)
            file_list = list(files) if is_list else ([files] if isinstance(files, str) else [])

            changed_here = False
            for idx, old_p in enumerate(file_list):
                if old_p not in rename_map:
                    continue
                new_p = rename_map[old_p]
                file_list[idx] = new_p
                changed_here = True

                old_base_p, _, _ = decompose_variant_prefix(old_p)
                new_base_p, _, _ = decompose_variant_prefix(new_p)
                old_b, old_rest = extract_brand_and_model(old_p, known_brands)
                new_b, new_rest = extract_brand_and_model(new_p, brand_candidates)
                _, old_clean_rest = extract_brand_and_model(old_base_p, known_brands)
                _, new_clean_rest = extract_brand_and_model(new_base_p, brand_candidates)
                brand_targets.append((old_b, new_b))

                # Update model display name only if it wasn't custom-curated
                clean_old_model = old_clean_rest.strip() or old_rest
                clean_new_model = new_clean_rest.strip() or new_rest
                cur_model_name = phone_entry.get("name", "")
                if cur_model_name == clean_old_model or cur_model_name == old_rest:
                    phone_entry["name"] = clean_new_model

                print(f"  ~ Renamed file prefix '{old_p}' -> '{new_p}' under '{old_brand_name}'")

            if changed_here:
                phone_entry["file"] = file_list if is_list else file_list[0]

        # If every phone in this brand entry renamed to the same new brand name
        if brand_targets:
            unique_new_brands = {nb for _, nb in brand_targets}
            if len(unique_new_brands) == 1:
                target_brand = next(iter(unique_new_brands))
                if target_brand.lower() != old_brand_name.lower():
                    # Only migrate brand name if it previously mirrored the old prefix's brand
                    if all(ob.lower() == old_brand_name.lower() for ob, _ in brand_targets):
                        existing_dest = next(
                            (b for b in phonebook if b is not brand_entry and b.get("name", "").lower() == target_brand.lower()),
                            None
                        )
                        if existing_dest is not None:
                            for pe in list(brand_entry.get("phones", [])):
                                phones_to_relocate.append((brand_entry, pe, target_brand))
                        else:
                            print(f"  ~ Renamed brand '{old_brand_name}' -> '{target_brand}' in place")
                            brand_entry["name"] = target_brand

    # Relocate phones if merged into an already-existing brand
    for src_brand, pe, target_brand in phones_to_relocate:
        dest_brand = next((b for b in phonebook if b.get("name", "").lower() == target_brand.lower()), None)
        if dest_brand is not None and pe in src_brand.get("phones", []):
            src_brand["phones"].remove(pe)
            dest_brand.setdefault("phones", []).append(pe)

    # Remove any brand emptied by relocation
    phonebook[:] = [b for b in phonebook if b.get("phones")]


def prune_missing_entries(phonebook, missing_prefixes):
    """
    Removes any variants, models, or brands whose measurement files no longer exist in /data/.
    """
    if not missing_prefixes:
        return

    for brand_entry in list(phonebook):
        brand_name = brand_entry.get("name", "")
        kept_phones = []

        for phone_entry in brand_entry.get("phones", []):
            files = phone_entry.get("file")
            suffixes = phone_entry.get("suffix")

            if isinstance(files, str):
                if files in missing_prefixes:
                    print(f"  - Pruned missing model '{brand_name} {phone_entry.get('name', files)}' ({files})")
                    continue
                kept_phones.append(phone_entry)
            elif isinstance(files, list):
                has_suffixes = isinstance(suffixes, list) and len(suffixes) == len(files)
                kept_files = []
                kept_suffixes = []

                for i, fn in enumerate(files):
                    if fn in missing_prefixes:
                        print(f"  - Pruned missing variant '{fn}' from '{brand_name} {phone_entry.get('name', '')}'")
                        continue
                    kept_files.append(fn)
                    if has_suffixes:
                        kept_suffixes.append(suffixes[i])

                if not kept_files:
                    print(f"  - Pruned empty model '{brand_name} {phone_entry.get('name', '')}'")
                    continue

                if len(kept_files) == 1 and (not has_suffixes or kept_suffixes[0] == ""):
                    phone_entry["file"] = kept_files[0]
                    phone_entry.pop("suffix", None)
                else:
                    phone_entry["file"] = kept_files
                    if has_suffixes:
                        phone_entry["suffix"] = kept_suffixes

                kept_phones.append(phone_entry)
            else:
                kept_phones.append(phone_entry)

        brand_entry["phones"] = kept_phones

    phonebook[:] = [b for b in phonebook if b.get("phones")]


def find_matching_model_for_variant(new_prefix, phonebook):
    """
    Determines if a new prefix belongs to an existing model as a variant.
    Returns (brand_entry, phone_entry, variant_suffix, insert_after_ex) if matched, else None.
    Supports both '<Base> G (<Mode>)' and '<Base> (<Mode>) G', '<Base> (<Mode>)', and '<Base> G'.
    Avoids greedy prefix collisions (e.g. Susvara vs Susvara Unveiled).
    """
    new_base, new_mode, new_glasses = decompose_variant_prefix(new_prefix)

    # Pass 1: Match exact prefix for simple '<ex> G' / '<ex> Glasses' (e.g. 'AUNE AR3000 Vienna' -> 'AUNE AR3000 Vienna G')
    if new_glasses and not new_mode:
        g_stripped = re.sub(r"\s+\b(G|Glasses)\b$", "", new_prefix, flags=re.IGNORECASE).strip()
        for brand_entry in phonebook:
            for phone in brand_entry.get("phones", []):
                files = phone.get("file")
                existing_prefixes = files if isinstance(files, list) else [files]
                for idx, ex in enumerate(existing_prefixes):
                    if isinstance(ex, str) and ex == g_stripped:
                        suffixes = phone.get("suffix")
                        ex_suffix = ""
                        if isinstance(suffixes, list) and len(suffixes) == len(existing_prefixes):
                            ex_suffix = suffixes[idx]
                        new_suffix = f"{ex_suffix} Glasses".strip() if ex_suffix else "Glasses"
                        return brand_entry, phone, new_suffix, ex

    # Pass 2: Match decomposed base prefix (handles '<Base> (<Mode>)', '<Base> G (<Mode>)', '<Base> (<Mode>) G', '<Base> G')
    if new_mode is not None or new_glasses:
        for brand_entry in phonebook:
            for phone in brand_entry.get("phones", []):
                files = phone.get("file")
                existing_prefixes = files if isinstance(files, list) else [files]
                for ex in existing_prefixes:
                    if not isinstance(ex, str):
                        continue
                    ex_base, _, _ = decompose_variant_prefix(ex)
                    if ex_base == new_base:
                        return brand_entry, phone, format_variant_suffix(new_mode, new_glasses), None

    return None


def insert_variant_cleanly(phone_entry, prefix, variant_suffix, insert_after_ex=None):
    """
    Inserts a variant into phone_entry['file'] and phone_entry['suffix'], keeping
    '(Mode)' + '(Mode) Glasses' pairs grouped cleanly while respecting manual non-paren order.
    """
    current_files = phone_entry.get("file")
    current_suffixes = phone_entry.get("suffix")

    if isinstance(current_files, str):
        current_files = [current_files]
        _, ex_mode, ex_glasses = decompose_variant_prefix(current_files[0])
        current_suffixes = [format_variant_suffix(ex_mode, ex_glasses)]

    if not isinstance(current_suffixes, list) or len(current_suffixes) != len(current_files):
        current_suffixes = ["" for _ in current_files]

    if insert_after_ex and insert_after_ex in current_files:
        idx = current_files.index(insert_after_ex) + 1
        current_files.insert(idx, prefix)
        current_suffixes.insert(idx, variant_suffix)
    else:
        _, new_mode, new_glasses = decompose_variant_prefix(prefix)
        # If all existing entries follow standard base/glasses/(mode) structure, sort cleanly
        is_standard = all(
            s in ("", "Glasses") or s.startswith("(")
            for s in current_suffixes
        )
        current_files.append(prefix)
        current_suffixes.append(variant_suffix)
        if is_standard:
            paired = list(zip(current_files, current_suffixes))
            paired.sort(key=lambda pair: variant_sort_key(pair[0]))
            current_files = [pair[0] for pair in paired]
            current_suffixes = [pair[1] for pair in paired]
        elif new_mode is not None:
            # Keep manual non-paren entries first, sort appended paren modes after
            head = [(f, s) for f, s in zip(current_files[:-1], current_suffixes[:-1]) if not s.startswith("(")]
            tail = [(f, s) for f, s in zip(current_files, current_suffixes) if s.startswith("(")]
            tail.sort(key=lambda pair: variant_sort_key(pair[0]))
            paired = head + tail
            current_files = [pair[0] for pair in paired]
            current_suffixes = [pair[1] for pair in paired]

    phone_entry["file"] = current_files
    phone_entry["suffix"] = current_suffixes


def update_phonebook():
    if not os.path.exists(DATA_DIR):
        print(f"Error: Directory '{DATA_DIR}' does not exist.")
        return

    # 1. Load existing curated phonebook
    phonebook = load_existing_phonebook()
    known_prefixes = get_known_prefixes(phonebook)

    # 2. Scan for measurement files in /data/ and collect file entries per prefix
    discovered_files = defaultdict(list)
    for fname in os.listdir(DATA_DIR):
        fpath = os.path.join(DATA_DIR, fname)
        if os.path.isfile(fpath):
            parsed = parse_filename(fname)
            if parsed:
                discovered_files[parsed["full_file_prefix"]].append(
                    (parsed["channel"], parsed["seating"], fpath)
                )

    discovered_prefixes = set(discovered_files.keys())

    # Safety guard: never wipe curated phone_book.json if /data/ appears empty
    if not discovered_prefixes and known_prefixes:
        print("Warning: No measurement .txt files discovered in /data/. Aborting phonebook modification.")
        return

    # 3. Compute content fingerprints for all discovered prefixes
    prev_hashes = load_previous_hashes()
    curr_hashes = {}
    for prefix, entries in discovered_files.items():
        h = compute_prefix_hash(entries)
        if h:
            curr_hashes[prefix] = h

    # 4. Identify missing and new prefixes
    missing_prefixes = known_prefixes - discovered_prefixes
    new_prefixes = discovered_prefixes - known_prefixes

    # 5. Match renamed files in place BEFORE pruning missing entries
    rename_map = {}
    if missing_prefixes and new_prefixes:
        rename_map = find_rename_matches(missing_prefixes, new_prefixes, prev_hashes, curr_hashes)
        if rename_map:
            print(f"Detected {len(rename_map)} renamed prefix(es):")
            apply_renames(phonebook, rename_map)
            missing_prefixes -= set(rename_map.keys())
            new_prefixes -= set(rename_map.values())

    # 6. Prune any remaining dead prefixes
    if missing_prefixes:
        print(f"Pruning {len(missing_prefixes)} missing prefix(es):")
        prune_missing_entries(phonebook, missing_prefixes)

    # 7. Process genuinely new prefixes
    sorted_new = sorted(new_prefixes)
    if sorted_new:
        print(f"Discovered {len(sorted_new)} new measurement prefix(es) to merge:")
        for np in sorted_new:
            print(f"  + {np}")

        known_brand_names = [b["name"] for b in phonebook]
        unmatched_new_models = []

        # Process base/glasses before parenthesized modes so matching is deterministic
        ordered_new = sorted(sorted_new, key=lambda p: variant_sort_key(p))

        for prefix in ordered_new:
            match = find_matching_model_for_variant(prefix, phonebook)
            if match:
                brand_entry, phone_entry, variant_suffix, insert_after_ex = match
                insert_variant_cleanly(phone_entry, prefix, variant_suffix, insert_after_ex)
                print(f"  -> Added variant '{variant_suffix}' to existing model '{phone_entry.get('name')}' under brand '{brand_entry.get('name')}'")
            else:
                unmatched_new_models.append(prefix)

        if unmatched_new_models:
            # Group by decomposed base_prefix so base, G, (Mode), G (Mode), and (Mode) G
            # discovered in the same run nest together under one model cleanly.
            grouped_by_base = defaultdict(list)
            for p in unmatched_new_models:
                base_p, mode_label, is_glasses = decompose_variant_prefix(p)
                grouped_by_base[base_p].append((p, mode_label, is_glasses))

            brand_grouped = defaultdict(list)
            for base_p, variant_items in grouped_by_base.items():
                brand, model_name = extract_brand_and_model(base_p, known_brand_names)
                brand_grouped[brand].append((model_name, variant_items))

            for brand, model_groups in brand_grouped.items():
                brand_entry = next((b for b in phonebook if b["name"].lower() == brand.lower()), None)
                if not brand_entry:
                    brand_entry = {"name": brand, "phones": []}
                    phonebook.append(brand_entry)

                for model_name, variant_items in sorted(model_groups, key=lambda x: natural_sort_key(x[0])):
                    variant_items.sort(key=lambda item: variant_sort_key(item[0], item[1], item[2]))
                    sorted_p = [item[0] for item in variant_items]
                    suffixes = [format_variant_suffix(item[1], item[2]) for item in variant_items]

                    if len(sorted_p) == 1 and suffixes[0] == "":
                        brand_entry["phones"].append({
                            "name": model_name,
                            "file": sorted_p[0]
                        })
                    else:
                        brand_entry["phones"].append({
                            "name": model_name,
                            "file": sorted_p,
                            "suffix": suffixes
                        })
                    print(f"  -> Added new model '{model_name}' under brand '{brand_entry['name']}' ({len(sorted_p)} variant(s))")

    # 8. Persist updated phonebook, hashes, inventory, FR similarity index, and mirror to /public/data/
    pb_changed = write_json_if_changed(OUTPUT_FILE, phonebook)
    write_json_if_changed(HASH_FILE, dict(sorted(curr_hashes.items())))
    generate_file_inventory()
    generate_fr_index(phonebook, discovered_files, curr_hashes)
    sync_data_to_public()
    write_json_if_changed(PUBLIC_OUTPUT_FILE, phonebook)

    if pb_changed or rename_map or missing_prefixes or sorted_new:
        print(f"Successfully updated {OUTPUT_FILE}")
    else:
        print("Phonebook is up to date.")


def build_similarity_freq_grid():
    """
    Canonical 1/6-octave log-spaced frequency grid (20 Hz to 16 kHz, 59 points)
    shared with assets/js/tool_components/findSimilar.js.
    """
    freqs = []
    k = 0
    while True:
        f = 20.0 * (2.0 ** (k / 6.0))
        if f > 15500.0:
            break
        freqs.append(round(f, 2))
        k += 1
    freqs.append(16000.0)
    return freqs


def parse_fr_txt_file(filepath):
    """
    Parses a REW / AudioTool measurement .txt file into sorted [(freq, db), ...].
    """
    pts = []
    try:
        with open(filepath, "r", encoding="utf-8", errors="ignore") as f:
            for line in f:
                s = line.strip()
                if not s or s.startswith("*"):
                    continue
                parts = re.split(r"[\s,]+", s)
                if len(parts) < 2:
                    continue
                try:
                    freq = float(parts[0])
                    db = float(parts[1])
                except ValueError:
                    continue
                if math.isfinite(freq) and math.isfinite(db) and freq > 0:
                    pts.append((freq, db))
    except OSError:
        return []
    pts.sort(key=lambda t: t[0])
    return pts


def resample_fr_log(pts, grid_freqs):
    """
    Interpolates [(freq, db), ...] onto grid_freqs linearly in log-frequency space.
    """
    if not pts:
        return None
    n = len(pts)
    log_pts = [(math.log(p[0]), p[1]) for p in pts]
    out = []
    idx = 0
    for gf in grid_freqs:
        lgf = math.log(gf)
        while idx < n - 1 and log_pts[idx + 1][0] < lgf:
            idx += 1
        if lgf <= log_pts[0][0]:
            out.append(log_pts[0][1])
        elif lgf >= log_pts[-1][0]:
            out.append(log_pts[-1][1])
        else:
            x0, y0 = log_pts[idx]
            x1, y1 = log_pts[idx + 1]
            if x1 == x0:
                out.append(y0)
            else:
                t = (lgf - x0) / (x1 - x0)
                out.append(y0 + t * (y1 - y0))
    return out


def compute_base_model_fingerprint(entries, grid_freqs):
    """
    Computes balanced L+R arithmetic average fingerprint on grid_freqs,
    mean-centered across the 200 Hz - 4000 Hz alignment anchor band.
    """
    left_curves = []
    right_curves = []
    for entry in entries:
        channel, _seating, fpath = entry
        pts = parse_fr_txt_file(fpath)
        resampled = resample_fr_log(pts, grid_freqs)
        if not resampled:
            continue
        ch_upper = str(channel).upper() if channel else ""
        if ch_upper == "L":
            left_curves.append(resampled)
        elif ch_upper == "R":
            right_curves.append(resampled)

    if not left_curves and not right_curves:
        return None

    m = len(grid_freqs)
    if left_curves:
        l_avg = [sum(c[i] for c in left_curves) / len(left_curves) for i in range(m)]
    else:
        l_avg = None

    if right_curves:
        r_avg = [sum(c[i] for c in right_curves) / len(right_curves) for i in range(m)]
    else:
        r_avg = None

    if l_avg and r_avg:
        avg = [(l_avg[i] + r_avg[i]) * 0.5 for i in range(m)]
    else:
        avg = l_avg if l_avg else r_avg

    anchor_vals = [avg[i] for i, f in enumerate(grid_freqs) if 200.0 <= f <= 4000.0]
    anchor_mean = (sum(anchor_vals) / len(anchor_vals)) if anchor_vals else 0.0
    return [round(v - anchor_mean, 2) for v in avg]


def generate_fr_index(phonebook, discovered_files, curr_hashes):
    """
    Writes data/fr_index.json containing one precomputed L+R average fingerprint
    per canonical base model (ignoring variants). Uses content hashes to skip
    re-parsing unchanged measurement files so dev/build stays instant.
    """
    grid_freqs = build_similarity_freq_grid()

    prev_by_file = {}
    if os.path.exists(FR_INDEX_FILE):
        try:
            with open(FR_INDEX_FILE, "r", encoding="utf-8") as f:
                prev_data = json.load(f)
            if (
                isinstance(prev_data, dict)
                and prev_data.get("version") == FR_INDEX_SCHEMA_VERSION
                and prev_data.get("freqs") == grid_freqs
                and isinstance(prev_data.get("models"), list)
            ):
                for item in prev_data["models"]:
                    if isinstance(item, dict) and item.get("file") and item.get("hash") and item.get("db"):
                        prev_by_file[item["file"]] = item
        except Exception:
            prev_by_file = {}

    models = []
    for brand_entry in phonebook:
        brand_name = brand_entry.get("name", "")
        for phone in brand_entry.get("phones", []):
            model_name = phone.get("name", "")
            f_field = phone.get("file")
            if isinstance(f_field, list) and f_field:
                base_file = f_field[0]
            elif isinstance(f_field, str) and f_field:
                base_file = f_field
            else:
                continue

            prefix_hash = curr_hashes.get(base_file, "")
            cached = prev_by_file.get(base_file)
            if cached and prefix_hash and cached.get("hash") == prefix_hash and len(cached.get("db", [])) == len(grid_freqs):
                db_vec = cached["db"]
            else:
                entries = discovered_files.get(base_file, [])
                if not entries:
                    continue
                db_vec = compute_base_model_fingerprint(entries, grid_freqs)
                if not db_vec:
                    continue

            models.append({
                "brand": brand_name,
                "name": model_name,
                "file": base_file,
                "hash": prefix_hash,
                "db": db_vec
            })

    payload = {
        "version": FR_INDEX_SCHEMA_VERSION,
        "freqs": grid_freqs,
        "models": models
    }

    if write_json_if_changed(FR_INDEX_FILE, payload):
        print(f"Generated FR similarity index with {len(models)} base models in {FR_INDEX_FILE}")
    return payload


def generate_file_inventory():
    if not os.path.exists(DATA_DIR):
        return {}

    inventory = defaultdict(list)
    for root, dirs, files in os.walk(DATA_DIR):
        for f in sorted(files):
            if f.endswith(".txt"):
                stem = f[:-4].strip()
                match = re.search(r"^(.*?)\s+([LR])\s*(\d*)$", stem, re.IGNORECASE)
                if match:
                    prefix = match.group(1).strip()
                else:
                    prefix = stem
                rel_path = os.path.relpath(os.path.join(root, f), DATA_DIR).replace("\\", "/")
                inventory[prefix].append(rel_path)

    sorted_inventory = {}
    for prefix in sorted(inventory.keys()):
        sorted_inventory[prefix] = sorted(inventory[prefix])

    if write_json_if_changed(INVENTORY_FILE, sorted_inventory):
        print(f"Generated file inventory with {len(sorted_inventory)} prefixes in {INVENTORY_FILE}")
    return sorted_inventory


if __name__ == "__main__":
    update_phonebook()
