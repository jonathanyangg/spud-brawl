# Soldier model credits and licence check

Checked 2026-12-24 by opening each page (licence as each page shows it that day).

**Model:** "S.W.A.T. Operator- 4k Followers Special Remaster" by SpatialNeglect (Sketchfab user jeandiz)
- Source: https://sketchfab.com/3d-models/swat-operator-4k-followers-special-remaster-f6923917c8014578b1c1cb2b4c249268
- Licence: Creative Commons Attribution 4.0 (CC BY 4.0), http://creativecommons.org/licenses/by/4.0/
- The creator's description: "this model was created with the great help of asset shared by amazing creators: ... All shared under CC-BY licence."
- Spud Brawl uses a modified version (see below), so the credits must say it was changed.
- The lightweight operator.v1.glb is derived from soldier.v1.glb by tools/soldier/preview.mjs. It retains the same rig and mesh and uses reduced 256 px JPEG color textures while the full materials load.

| Part | Author | Source | Licence shown | Notes |
|---|---|---|---|---|
| Gloves ("Gloves for fps game") | bobeer | https://skfb.ly/6TICP | CC BY | |
| NVGs ("Quad Night Vision Goggle") | VassKacsoHunor | https://skfb.ly/6XssB | CC BY | |
| Helmet ("PBR Tactical Helmet") | Simon Coenen | https://skfb.ly/JEny | CC BY | |
| Uniform ("Russian Soldier") | Bzovius | https://skfb.ly/6VM8q | CC BY | the model's description calls it "Soldier Uniform" |
| Boots ("Army boots") | Albin | https://blendswap.com/blend/18191 | CC BY 4.0 | on Blendswap, not Sketchfab |
| Balaclava | Shedmon | https://skfb.ly/6R8CW | CC BY | the page has no download button of its own (it ships inside the SWAT model) |
| Vector gun ("KRSV VECTOR") | h1ggs | https://skfb.ly/6SEFK | CC BY | only credit it if the rifle is kept; the plan removes it |

Modifications made (tools/soldier/build.mjs, also summed up on the in-game Credits screen): rifle and eyelashes removed;
parts nobody can see removed and the rest simplified into three detail levels; the goggles' four tubes rebuilt; the
printed camouflage replaced with plain cloth for the game's own uniforms; three small maker/safety labels painted out;
the green glow removed; masks added for team colour, uniform and skin; bones renamed, in T-pose, facing -z; compressed.

## Result

| | Triangles | Notes |
|---|---|---|
| LOD0 | 10,221 | |
| LOD1 | 4,463 | |
| LOD2 | 1,599 | |

2 materials (body, head), 51 bones (Mixamo names), 6 textures at 1024 px (KTX2), Meshopt geometry, 3.01 MB in all.
1.84 m tall; the head, body and leg hit spheres cover the same parts as on the box soldier.
Rebuild: put the source at assets/source/swat_operator_source.glb (SHA-256 12ae775286e3cbd45ff572ae621c3ca489fbad6e44b1cd5cadbe38e3c6fa6567, not in git), then
`node tools/soldier/build.mjs`.

# Map surfaces and sky

From [Poly Haven](https://polyhaven.com), all [CC0](https://polyhaven.com/license) (no credit required; given anyway).
Fetched and packed by `node tools/textures/build.mjs`: white_rough_plaster, clay_roof_tiles_03, roof_slates_03,
weathered_brown_planks, castle_wall_slates, medieval_blocks_03, brick_wall_006, cobblestone_floor_08, grass_path_2,
leafy_grass, asphalt_02, concrete_layers_02, concrete_floor_02, container_side, corrugated_iron_02, blue_metal_plate,
gravel_floor_02, coast_sand_01, clay_plaster, sandstone_blocks_05, rock_face_03, snow_02, weathered_plank_siding,
thatch_roof_angled, and the skies kloofendal_48d_partly_cloudy, kloofendal_overcast, kloofendal_43d_clear,
kloofendal_38d_partly_cloudy, kloppenheim_06 and table_mountain_1 (all "_puresky"). container_side, corrugated_iron_02
and blue_metal_plate are turned grey so the game can paint them. Everything else (props, vehicles, windows, trees,
palms, mountains) is made in code.
