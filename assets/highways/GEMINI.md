# Gemini implementation prompt for Vitruvius

Work in the Vitruvius engine checkout. Read the adjacent [agent workflow](AGENT-WORKFLOW.md) and inspect the existing implementation before modifying it. Implement, profile and self-test the following improvements in reviewable stages. Keep the engine generic. Use CloverFlex as a regression fixture. If unavailable, build a small synthetic HDA with two strips, a movable fork, a bridge, saved curve overrides, component groups and a deliberately blocking validation error. State which fixture you used. Preserve unrelated work, IDs and project compatibility. Use temporary copies. Do not publish, replace the live mod or write world blocks.

## P0 — trustworthy editing and validation

1. Reproduce the difference between a CLI evaluation that prints a block count and the Minecraft scene refusing placement. Compare GraphEvaluator, Workbench CLI, SceneOutput and linked assembly loading with identical overrides. Add an opt-in strict CLI mode and machine-readable report with severity, code, node, input, coordinates when available, number of blocks and component counts. Strict mode must fail on blocking diagnostics even with nonempty geometry. Preserve existing CLI compatibility. Test valid, warning-only, blocking and unreadable files.
2. In the editor distinguish parse errors from valid graphs with invalid parameters. The reported UI showed “file unreadable” alongside a ramp validation error. Deduplicate repeated errors, identify the affected control, offer focus and per-control reset, and retain the last valid preview with an explicit stale indicator. Prevent invalid or stale output from being exported or copied into the world. Confirm a subsequent valid edit clears the warning without reopening.
3. Add a replayable regression runner for saved curve points, lane changes, independent endpoint edits, undo, redo, reset, reload and linked-source upgrades. Log the smallest failing edit sequence. The double width offset was an asset defect. Test for it without hardcoding motorway logic in the engine.

## P1 — responsive preview

Measure first. Record commit, runtime, hardware, render settings, heap, fixture sizes and sample counts. Trace the full path from input through graph evaluation, Python nodes, component splitting, file writes, meshing, upload and visible frame. Report cold open separately from warm p50 and p95. Measure at least 30 warm edits, a five-second 20 Hz curve drag, a no-op, two independent instances, and memory after 100 edits. Include render thread stalls, queue depth, cache hit rate and time from release to final geometry. CLI time cannot substitute for visible latency.

Use profiling evidence to prioritize lazy switches, dirty subgraph evaluation, bounded caches, coalescing stale edits, generation IDs and reusing unchanged meshes. Include upstream revisions, seeds, curves, transforms, block states and instance overrides in cache dependencies. Keep GPU calls on the render thread. Make draft-while-dragging an optional native HDA capability with automatic full rebuild on release. Never serialize draft output as final. Test cancellation, project close during build and rapid switching. Compare sorted final positions, exact states, groups, bounds and diagnostics with uncached evaluation. Aim for p95 draft feedback below 100 ms and 2× faster warm full builds on identical hardware. Report misses and remaining bottlenecks.

## P1 — reliable catalog previews

Inspect ThumbnailCache.make, AssetLibraryPanel.thumbnail, ProceduralAssets.PREVIEW and all preview writers. In the observed checkout the assembly reader tries the matching PNG and then preview.png when the first is absent. It rejects either dimension above 384 or files over 2,000,000 bytes. Seven local München images were 512 square and Flex was 400 square. Treat this as a reproducible incompatibility. Check other placeholder causes separately.

- Share a size policy between writers and readers. Support bounded downsampling of ordinary legacy 400 and 512 px thumbnails. Inspect dimensions and byte limits before decoding. Retain hard allocation limits and reject malicious or corrupt files.
- Test 384, 400, 512, oversized, missing, corrupt and stale files, invalid primary with valid fallback, and multiple loose assemblies sharing a directory. Prevent an unrelated shared PNG from being shown for every loose file. Invalidate cached failures when an image appears or changes.
- Add a reason tooltip and a regenerate action for selected or missing previews, with progress and cancellation. Keep work off the render thread. Never execute untrusted procedural code merely because the user browses a folder. Preserve custom artwork. Test Unicode search, clipped names, filename tooltips and source badges distinguishing linked projects from library entries.

## P2 — promote recurring workarounds to supported tools

- Provide a reusable curve attachment with station, tangent, elevation, local reference frame, signed offset and optional limits. Show constrained handles and the affected span. Expose a callback or validator for swept-width and clearance checks. Test width changes, point reversal, sharp bends and conflicting endpoints.
- Extend existing component tools. Offer authored hierarchy, automatic block-ID grouping and optional full-state grouping on procedural outputs. Preserve authored paths by default. Support search, solo, hide, restore, per-group counts and material totals. Verify with two differently oriented stairs, empty groups and overlapping memberships. Rebuilding must preserve visibility without duplicating blocks.
- Add an optional inspection overlay for changed blocks, broken boundaries, clearance and light coverage. Label simulated light estimates clearly. Provide saved test poses and one-click before/after comparison. Make a folder Reset click distinct from expanding the folder. Reproduce the suspected hit-target conflict before changing it.

## Definition of done

Start with failing tests. Implement in priority order, running the existing suite plus targeted tests after each stage. Use the workflow matrix and a small unrelated HDA. Deliver a patch, reproducible commands, raw benchmark data, before/after table, live screenshots where available, compatibility notes and rollback steps. Separate observed results, hypotheses and deferred work. If the game cannot run, explicitly mark live tests pending. Never report a target as a measured result.
