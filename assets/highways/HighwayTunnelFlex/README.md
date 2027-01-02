# Highway Tunnel Flex

General straight, curved (`-90°..+90°`), graded (`Exit_Y`), and custom-spline (`Tunnel_Route`) highway tunnel HDA built to match the premade Autobahn 2x (`basic_autobahn_2x_b` / `DiamondFlex`) and Bundesstraße (`Bundesstraße_standart_tunnel_*`) kits.

![Plan View](plan.png)

## Features

- **Alignment & Grade:** Parametric `Turn_Angle` (`-90°..+90°`, `0°` = straight, `+90°` = right turn S→W), `Curve_Radius` (`36..256`), independent tunnel (`8..512`) and open-approach (`6..384`) lengths, `Exit_Y` (`-32..+32`) with `Grade_Run` and `Grade_Zone`, plus optional Vitruvius `Tunnel_Route` (`curve_input`) spline override.
- **Cross-Sections & Bore Styles:** Autobahn 2x twin-bore (`Lanes_Per_Dir` 2–3, optional emergency cross-passages) or Bundesstraße single-bore (`1–2` lanes/dir); Deep Vaulted Arch (`tunnel_deep_a`) or Low Ribbed Box (`tunnel_low_a`).
- **4 Grounded Portals & Autobahn Fences:** Oblique 1:2 scarfed arch hood (`portal_deep_a`), curved canopy brow (`var_01`), stepped wingwall headwall (`var_02`), and parapet overpass + vented retaining trench (`var_03`). Selectable `Noise_Fence` (`Off`, `Autobahn Plinth (DiamondFlex)` default, `Classic Dirt`) with `Fence_Offset`, stopping cleanly before portal cheeks.
- **Portal Earth Integration, Dams & Heavymatics:** Independent `Entry_Portal_Earth` / `Exit_Portal_Earth` (`Off`, `Crown + Saddle Collar`, `Right Flank (+Crown)`, `Left Flank (+Crown)`, `Both Flanks (+Crown)` with `Portal_Earth_Depth` and `Portal_Earth_Slope`), optional bulk `Tunnel_Cover`, continuous `Embankment_Depth` hollow dams under approaches and portal cheeks, interior-only mountain `Earthworks/DIG`, smooth `Trench_Slope` (`1:1`, `Natural 3:2`, `Gentle 2:1`) retaining-wall-respecting cuts, dedicated toggleable `Earthworks/Clear_Trees` (`Clear_Trees`, `Clear_Trees_Margin`, `Clear_Trees_Floor_Y`), `CLEAR`, `PROTECT`, `Cutaway_Mode`, `Layout_Only` draft mode, 4-key rotation-safe connected walls/bars, disjoint Outliner components, and 3D-BFS verified 0-dark-spot lighting.

## Rebuild & Verify

```powershell
python tools-dev/test_tunnel.py
python tools-dev/build_tunnel.py
```
