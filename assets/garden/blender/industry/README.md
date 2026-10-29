# DUET-52 supplied AI industry models

Route C: the user's eight original models from the [public Drive folder](https://drive.google.com/drive/folders/1Aj7CGdseytl2oguDRgZ1czFvl5_Y17lU). All 16 parts were concatenated in part00 / part01 order and all eight complete GLBs passed the supplied `SHA256SUMS.txt`. Original 30–42 MB files and intermediate raw exports remain in ignored `work/`, outside version control.

The `.blend` files here are the cleaned, flat shaded, texture-free sources. Runtime main and LOD files in `games/garden/public/models/industry/` are **already meshopt compressed before import**, as requested. `source-manifest.json` records the original SHA256 hashes and metre-scale footprints; `budgets.json` records measured compressed bytes and triangle counts. All nodes use lowercase hyphenated names; exports use glTF Y-up / +Z-front, with the base centred at the origin.

Rebuild from the supplied original files (not synthetic replacements):

```sh
# Reassemble the two pieces of each model in work/industry-source/.
# Put the supplied SHA256SUMS.txt in that directory too.
(cd work/industry-source && sha256sum -c SHA256SUMS.txt)
.blender-venv/bin/python games/garden/scripts/blender/clean_industry.py work/industry-source
node scripts/import-industry-models.mjs
npm run build
```

`clean_industry.py` bakes the original base-colour image into vertex colours before welding and decimation, then assigns solid flat face colours, removes UVs/images/old materials, applies scale, and saves compact `.blend` sources. Raw GLBs go to `work/industry-cleaned/`; `import-industry-models.mjs` compresses and checks them before writing runtime files. `scripts/build.mjs` understands already compressed inputs and checks budgets again against the actual distribution.

The route C material conversion happens inside Blender: sample each original UV's base-colour texel into linear vertex colours, weld and decimate, average and quantize those colours per face, and write the corner `Col` colour attribute. Faces use flat normals. A new matte material uses only vertex colour for base colour, roughness 0.9 and metallic 0; original normal, metallic/roughness and image nodes are removed along with every image and UV layer. Exports contain **zero image textures**; the source PBR appearance is reduced to solid face colours rather than retained as a texture. This keeps the supplied geometry and recognizable colour blocks while following AGENTS.md §2.2 route C and §2.3.

The separate orthographic front/back/left/right images in `assets/garden/reference/industry/<asset>/` were rendered from those cleaned meshes, with equal framing and actual opposite views:

```sh
.blender-venv/bin/python games/garden/scripts/blender/inspect_and_preview.py --four-views \
  work/industry-cleaned/sawmill.glb assets/garden/reference/industry/sawmill/
```

The additional `previews/` directory under each asset contains the script's standard front / side / three-quarter / top previews, as requested by §3 (four independent files, not a collage):

```sh
.blender-venv/bin/python games/garden/scripts/blender/inspect_and_preview.py \
  work/industry-cleaned/sawmill.glb assets/garden/reference/industry/sawmill/previews/
```

## Warehouse-only replacement (2026-10-16)

The supplied Hunyuan warehouse is a new route-C source, not a recreation from images. Its two parts total 36,872,076 bytes; SHA256 is `05f21a01c82c5be6c40dbf075cf319750b7d8c3df97ffbac44b2c945e1179f45`, verified against the updated Drive checksum file and the user-provided hash. The original has 50,000 triangles and base-colour, normal and metallic/roughness images. The same Blender conversion above removes all three image maps, every UV layer and the old PBR material. Only flat face vertex colours remain, using a nonmetallic roughness-0.9 material.

To replace only this source without regenerating the previous seven assets:

```sh
.blender-venv/bin/python games/garden/scripts/blender/clean_industry.py work/industry-source --only warehouse
node scripts/import-industry-models.mjs work/industry-cleaned-warehouse
npm run build
```

The main warehouse is 18,000 triangles / 534,168 bytes; LOD is 3,500 / 113,176. Main dimensions are about 2.160 × 1.314 × 2.700 m (X/Y/Z); LOD differs by less than 1 cm per axis. Both are centred on the original warehouse scene location, front +Z, scale 1. Each runtime bounding box is separately grounded at local Y=0.02, with the existing warehouse badge anchored 0.43 m above its roof. The original code warehouse remains only as the loading/download-failure fallback. The porch lamp has a tiny code glow core on the existing separate world-controlled material and a local warm night light, added after independent review found the entrance unreadable at night. No workshop, terrain, recipe, inventory or queue is changed. All 14 previous runtime GLBs are byte-identical.

The `warehouse/` orthographic PNGs and `warehouse/previews/` are inspection renders of the cleaned supplied mesh. The user’s new design four-view images were not included in this handoff; these rendered views are not claimed to be those original design images.

## Budget choices

- Workshops and station: 18,000 triangles each, main GLBs 529–543 KB (decimal).
- Every LOD: 3,500 triangles, 109–118 KB; swap to LOD at distance or in low quality mode.
- Locomotive + cargo wagon + flower wagon: 16,000 triangles / 500,064 bytes combined, within DUET-44's entire-train budget.
- No original image textures or normal/metallic maps are retained.
- Industry models do not participate in the opening progress bar. Requests start when the camera's target enters the industry region; subsequent distant views use LOD. Download failure keeps a simple code placeholder interactive.

## DUET-44 boundary

Station, locomotive, cargo wagon and flower wagon are compressed **static source assets only** in this delivery. This does not establish track gauge, wheel pivots, detachable cargo, coupler anchors, mixed-train assembly or curve/station clearance. Those require the separate measurement, mesh separation, alignment and dynamic acceptance work specified in DUET-44. The original single-mesh AI exports must not be treated as already rigged train components.

## DUET-44 railway integration (2026-10-17)

The four train/station assets now have a separate integrated runtime pipeline;
see [BD-217.md](BD-217.md) for rebuilding, rail gauge, wheel/coupler measurements,
transport ledgers, compatibility and #61/#64 integration boundaries. The earlier
"static assets only" section above describes the DUET-52 handoff, not this delivery.
The four supplied original GLBs are now tracked in `source/`, at the user's explicit
request. Their checksums still match `SOURCE_SHA256SUMS.txt`. Review screenshots
and updated four-view renders go only to the temporary screenshot branch.
