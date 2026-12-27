import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseGraphScript, extractExposedParams, graphHasPython } from "../js/engine/graph_script.js";
import { evaluateGraph } from "../js/engine/evaluator.js";
import { resetIds } from "../js/engine/graph_model.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assetsDir = path.resolve(__dirname, "../../assets");

const tests = [
  { name: "dam_generator", file: "dam_generator/dam_generator_hda.vgs", expectNative: true },
  { name: "brutalist_bot_base", file: "brutalist_bot_base/brutalist_bot_base_hda.vgs", expectNative: true },
  { name: "manhattan_bot_base_stilts", file: "manhattan_bot_base_stilts/manhattan_bot_base_stilts.vgs", expectNative: true },
  { name: "manhattan_bot_base", file: "manhattan_bot_base/manhattan_bot_base.vgs", expectNative: false },
  { name: "ribbon_tower_generator", file: "ribbon_tower_generator/ribbon_tower_generator.vgs", expectNative: false },
  { name: "skyscraper_generator", file: "skyscraper_generator/skyscraper_generator.vgs", expectNative: false },
  { name: "skyscraper_lattice", file: "skyscraper_lattice/skyscraper_lattice.vgs", expectNative: false },
  { name: "shulker_box_loader", file: "shulker_box_loader/shulker_box_loader_hda.vgs", expectNative: false },
  { name: "shulker_box_unloader", file: "shulker_box_unloader/shulker_box_unloader_hda.vgs", expectNative: false },
  { name: "shulker_box_station", file: "shulker_box_station/shulker_box_station_hda.vgs", expectNative: false },
];

let failed = 0;

for (const t of tests) {
  resetIds();
  const full = path.join(assetsDir, t.file);
  const text = fs.readFileSync(full, "utf8");
  try {
    const parsed = parseGraphScript(text);
    const hasPy = graphHasPython(parsed.graph);
    const params = extractExposedParams(parsed.graph);
    console.log(`\n[PARSE OK] ${t.name}: nodes=${parsed.graph.nodes.length}, hasPy=${hasPy}, exposedParams=${params.length}`);
    if (params.length <= 12) {
      console.log("  params:", params.map((p) => `${p.name}(${p.type}=${JSON.stringify(p.defaultValue)})`).join(", "));
    } else {
      console.log("  params (first 10):", params.slice(0, 10).map((p) => `${p.name}(${p.type}=${JSON.stringify(p.defaultValue)})`).join(", "));
    }
    if (hasPy !== !t.expectNative) {
      throw new Error(`Expected hasPy=${!t.expectNative}, got ${hasPy}`);
    }
    if (t.expectNative) {
      const t0 = performance.now();
      const res = await evaluateGraph(parsed.graph, { displayId: parsed.display });
      const dt = (performance.now() - t0).toFixed(1);
      const b = res.bounds;
      console.log(`  [EVAL OK] ${dt}ms | blocks=${res.geometry.blocks.size} | size=${b.size.x}x${b.size.y}x${b.size.z} | min=(${b.min.x},${b.min.y},${b.min.z}) | palette=${res.palette.states.length - 1} states`);
      if (res.geometry.blocks.size === 0) throw new Error("Evaluated to 0 blocks!");

      // Test Dam Generator across all 6 modes + weathering!
      if (t.name === "dam_generator") {
        const modeParam = params.find((p) => p.name === "Mode");
        const mixPctParam = params.find((p) => p.name === "Surface_Mix_Percent");
        for (let m = 0; m <= 5; m++) {
          const r = await evaluateGraph(parsed.graph, {
            displayId: parsed.display,
            overrides: { [modeParam.id]: m, [mixPctParam.id]: 35 },
          });
          const mb = r.bounds;
          console.log(`    Mode ${m} (+35% weathering): blocks=${r.geometry.blocks.size}, size=${mb.size.x}x${mb.size.y}x${mb.size.z}, states=${r.palette.states.slice(1).join(", ")}`);
          if (r.geometry.blocks.size === 0) throw new Error(`Dam mode ${m} produced 0 blocks!`);
        }
      }

      // Test Brutalist Bot Base swapping Stair_Block to stone_brick_stairs and changing Dump_Stories
      if (t.name === "brutalist_bot_base") {
        const stairParam = params.find((p) => p.name === "Stair_Block");
        const dumpParam = params.find((p) => p.name === "Dump_Stories");
        const r = await evaluateGraph(parsed.graph, {
          displayId: parsed.display,
          overrides: { [stairParam.id]: "minecraft:stone_brick_stairs", [dumpParam.id]: 2 },
        });
        const stairStates = r.palette.states.filter((s) => s.includes("stone_brick_stairs"));
        console.log(`    Dump=2 + stone_brick_stairs: blocks=${r.geometry.blocks.size}, size=${r.bounds.size.x}x${r.bounds.size.y}x${r.bounds.size.z}, stairStates=${stairStates.join(", ")}`);
        if (stairStates.length === 0) throw new Error("Expected stone_brick_stairs after swap!");
        if (r.bounds.size.y >= res.bounds.size.y) throw new Error("Expected Dump_Stories=2 to be shorter than 6!");
      }

      // Test Manhattan Bot Base (Stilts) changing Stilt_Length
      if (t.name === "manhattan_bot_base_stilts") {
        const stiltParam = params.find((p) => p.name === "Stilt_Length");
        const r = await evaluateGraph(parsed.graph, {
          displayId: parsed.display,
          overrides: { [stiltParam.id]: 16 },
        });
        console.log(`    Stilt_Length=16: blocks=${r.geometry.blocks.size}, size=${r.bounds.size.x}x${r.bounds.size.y}x${r.bounds.size.z}`);
        if (r.bounds.size.y !== res.bounds.size.y + 8) {
          throw new Error(`Expected height +8, got ${res.bounds.size.y} -> ${r.bounds.size.y}`);
        }
      }
    }
  } catch (err) {
    failed++;
    console.error(`[FAIL] ${t.name}:`, err);
  }
}

if (failed > 0) {
  console.error(`\n${failed} test(s) failed.`);
  process.exit(1);
}
console.log("\nALL TESTS PASSED!");
