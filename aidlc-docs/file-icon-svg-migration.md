# File-type icon migration: PNG → SVG

Replaced the PNG file-type icons with the new SVGs supplied in `projects/sample-app/src/assets/fileicon/`
(that source folder has since been **deleted**, as requested).

- **New icons live in:** `projects/cometchat-uikit/src/lib/assets/` (served at runtime as `assets/…`).
- **Only reference updated:** `FILE_TYPE_ICONS` in
  `projects/cometchat-uikit/src/lib/components/cometchat-file-bubble/cometchat-file-bubble.types.ts`
  (consumed by both the message file-bubble and the composer attachment tile).

## Mapping (all 10 supplied SVGs used ✅)

| Supplied SVG (`fileicon/`) | Installed as (`lib/assets/`) | Replaced PNG (deleted) | `FILE_TYPE_ICONS` keys |
|---|---|---|---|
| `pdf.svg`  | `file_type_pdf.svg`         | `file_type_pdf.png`         | pdf |
| `word.svg` | `file_type_word.svg`        | `file_type_word.png`        | doc, docx |
| `xlsx.svg` | `file_type_xlsx.svg`        | `file_type_xlsx.png`        | xls, xlsx, csv |
| `ppt.svg`  | `file_type_ppt.svg`         | `file_type_ppt.png`         | ppt, pptx |
| `text.svg` | `file_type_txt.svg`         | `file_type_txt.png`         | txt, js, ts, html, css, json |
| `jpg.svg`  | `file_type_jpg.svg`         | `file_type_jpg.png`         | jpg, jpeg, png, gif |
| `mp3.svg`  | `file_type_mp3.svg`         | `file_type_mp3.png`         | mp3, wav |
| `mov.svg`  | `file_type_mov.svg`         | `file_type_mov.png`         | mp4, mov, avi |
| `link.svg` | `file_type_link.svg`        | `file_type_link.png`        | *(none — not referenced by `FILE_TYPE_ICONS`; asset swapped for parity)* |
| `_.svg`    | `file_type_unsupported.svg` | `file_type_unsupported.png` | default |

## ⚠️ Not covered — needs attention

- **zip / archives**: no `zip.svg` was supplied, so `FILE_TYPE_ICONS` for **zip, rar, tar, gz** still
  points at the old **`file_type_zip.png`** (kept, not deleted). Provide a `zip.svg` to complete the
  migration and I'll swap it + delete the PNG.

## Notes

- `file_type_link.svg` is installed but currently unused — `FILE_TYPE_ICONS` has no `link` key. Kept
  for parity with the supplied set; wire it up if link/URL attachments should show it.
- All remaining `file_type_*` assets are now SVG except `file_type_zip.png`.
