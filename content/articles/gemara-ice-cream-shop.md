---
title: Gemara, Explained with an Ice Cream Shop
category: Explainer
eyebrow: An interactive Gemara guide
cta: Explore the 7 Layers|#layers
description: What Gemara actually is, in words a five-year-old could follow, for contributors who are new to it. Every example file is real and passes the Gemara schema.
date: 2026-12-13
status: draft
chips: Written by a newcomer, not a maintainer|All 6 example files pass cue vet
project: gemaraproj
---
## The one-sentence version

**Gemara lets a team write down its rules, and what happened when it checked them, in a form a computer can read.**

That is all. The rest of this page is the same idea, told with ice cream.

## Meet the Scoop Shop

Imagine a small ice cream shop. The owner wants three things:

1. **Ice cream that is safe to eat.**
2. **A way to prove it is safe**, to customers and to the health inspector.
3. **No arguments later** about what the rules were, or who checked what.

Most shops keep their rules in a binder and their checks on sticky notes. Nobody can search a binder, and a sticky note cannot tell a computer anything. Gemara is what you get when the binder and the sticky notes are written in a shape both people and programs can understand.

## The seven layers, one tap at a time

Gemara has seven layers. Tap a layer to see what it means in the shop, what its real name is, and a real file.

<div class="layers" id="layers">
<div class="layer-tabs" role="tablist" aria-label="Gemara layers">
<button role="tab" data-kind="def" data-layer="1" aria-selected="true">1</button>
<button role="tab" data-kind="def" data-layer="2">2</button>
<button role="tab" data-kind="def" data-layer="3">3</button>
<button role="tab" data-kind="real" data-layer="4">4</button>
<button role="tab" data-kind="meas" data-layer="5">5</button>
<button role="tab" data-kind="meas" data-layer="6">6</button>
<button role="tab" data-kind="meas" data-layer="7">7</button>
</div>
<section class="layer-panel" data-layer="1">
<p class="kid">"Here is some good advice about keeping ice cream safe."</p>
<h3>Layer 1: Vectors and Guidance</h3>
<p><span class="gtag def">Definition layer</span> <code>GuidanceCatalog</code>, <code>VectorCatalog</code>, <code>PrincipleCatalog</code></p>
<p>Before the shop writes rules, it reads advice: "keep things cold". Advice is not a rule yet. It says what a good outcome looks like, not exactly how to get there.</p>
<pre><code>guidelines:
  - id: GUIDE-COLD-01
    title: Keep the freezer cold
    group: cold
    objective: Ice cream stays frozen so it stays safe.</code></pre>
<p><a href="../../gemara-ice-cream/l1-guidance.yaml">Full file: l1-guidance.yaml</a></p>
</section>
<section class="layer-panel" data-layer="2">
<p class="kid">"Okay, here are the rules we can actually check."</p>
<h3>Layer 2: Threats and Controls</h3>
<p><span class="gtag">Definition layer</span> <code>ControlCatalog</code>, <code>ThreatCatalog</code>, <code>CapabilityCatalog</code></p>
<p>Advice becomes a <strong>control</strong>: a rule with a number you can test. "Keep the freezer cold" turns into "the freezer MUST stay at or below -18 degrees". Each rule gets an id, so nobody has to guess which rule was meant.</p>
<pre><code>controls:
  - id: COLD-01
    title: Freezer stays cold
    assessment-requirements:
      - id: COLD-01.AR01
        text: The freezer MUST stay at or below -18 degrees Celsius.</code></pre>
<p><a href="../../gemara-ice-cream/l2-controls.yaml">Full file: l2-controls.yaml</a></p>
</section>
<section class="layer-panel" data-layer="3">
<p class="kid">"These are the rules <em>we</em> promise to follow."</p>
<h3>Layer 3: Risk and Policy</h3>
<p><span class="gtag">Definition layer</span> <code>RiskCatalog</code>, <code>Policy</code></p>
<p>A catalog lists many possible rules. A <strong>policy</strong> is the shop choosing which ones it follows, who is responsible, and how often it checks. Here the owner says: "we use the cold rule, and a thermometer checks it every morning."</p>
<pre><code>adherence:
  assessment-plans:
    - id: AP-COLD-01
      requirement-id: COLD-01.AR01
      frequency: every morning</code></pre>
<p><a href="../../gemara-ice-cream/l3-policy.yaml">Full file: l3-policy.yaml</a></p>
</section>
<section class="layer-panel" data-layer="4">
<p class="kid">"This is what we actually do: scoop and serve ice cream."</p>
<h3>Layer 4: Sensitive activities</h3>
<p><span class="gtag real">Real life</span> This layer is not a file.</p>
<p>It is the real thing the shop does: making and serving ice cream. The rules in layers 1 to 3 are about it, and the checks in layers 5 to 7 look at it. So Gemara does not write it down. It just points at it.</p>
</section>
<section class="layer-panel" data-layer="5">
<p class="kid">"The thermometer looked. The freezer was too warm."</p>
<h3>Layer 5: Intent and Behavioral Evaluation</h3>
<p><span class="gtag meas">Measurement layer</span> <code>EvaluationLog</code></p>
<p>Someone (here a robot thermometer) checks the shop against the policy and writes down what it found, with a time stamp. It does not fix anything. It only looks and reports.</p>
<pre><code>result: Failed
evaluations:
- name: freezer temperature
  result: Failed
  message: Too warm
  assessment-logs:
  - result: Failed
    message: Freezer read -10 C</code></pre>
<p><a href="../../gemara-ice-cream/l5-eval.yaml">Full file: l5-eval.yaml</a></p>
</section>
<section class="layer-panel" data-layer="6">
<p class="kid">"Uh oh. Sound the alarm and move the ice cream!"</p>
<h3>Layer 6: Preventive and Remediative Enforcement</h3>
<p><span class="gtag meas">Measurement layer</span> <code>EnforcementLog</code></p>
<p>When a check fails, the shop acts. It might stop something bad before it happens (prevent) or fix it afterwards (remediate). This log records what the shop did, and which failed check made it do it.</p>
<pre><code>actions:
  - disposition: Enforced
    message: Sounded the alarm and moved the ice cream to freezer 2
    steps:
      - alarm.sound
      - staff.moveIceCream</code></pre>
<p><a href="../../gemara-ice-cream/l6-enforcement.yaml">Full file: l6-enforcement.yaml</a></p>
</section>
<section class="layer-panel" data-layer="7">
<p class="kid">"The inspector visits and reads all the notes."</p>
<h3>Layer 7: Audit and Continuous Monitoring</h3>
<p><span class="gtag meas">Measurement layer</span> <code>AuditLog</code></p>
<p>The health inspector reads the policy, the check and the fix, then writes a verdict. Because every earlier step is a file with ids, the inspector can follow the trail instead of asking for screenshots.</p>
<pre><code>summary: The freezer failed once, but the shop reacted
  fast and fixed it.
results:
  - id: AR-COLD-01
    type: Observation</code></pre>
<p><a href="../../gemara-ice-cream/l7-audit.yaml">Full file: l7-audit.yaml</a></p>
</section>
</div>

## Two teams of layers

- **Layers 1 to 3 are definition layers.** They produce *documents*: advice, rules, a policy. You write them once and reuse them.
- **Layers 5 to 7 are measurement layers.** They produce *timestamped logs*: what was checked, what was done, what the inspector said. There are many of them, one per moment.
- **Layer 4 is the real world** in the middle that both sides point at.

Here is the same picture as a map:

```mermaid
flowchart LR
  subgraph DEF["Definition layers: produce documents"]
    direction LR
    L1["Layer 1<br/>Vectors and Guidance"]
    L2["Layer 2<br/>Threats and Controls"]
    L3["Layer 3<br/>Risk and Policy"]
    L1 -->|"referenced by"| L2
    L2 -->|"imported by"| L3
  end
  L4(["Layer 4<br/>Sensitive activities"])
  L3 -->|"defines what<br/>is acceptable"| L4
  subgraph MEAS["Measurement layers: produce timestamped logs"]
    direction LR
    L7["Layer 7<br/>Audit"]
    L5["Layer 5<br/>Evaluation"]
    L6["Layer 6<br/>Enforcement"]
    L7 -.->|"reviews"| L5
    L5 -->|"noncompliance<br/>findings"| L6
  end
  L7 -.->|"reviews"| L6
  L5 -.->|"tests conformance with"| L3
  L5 -.->|"inspects"| L4
```

## Why does this help?

Because the files point at each other by id. The thermometer's report says *which* rule it checked (`COLD-01.AR01`). The alarm log says *which failed check* caused it. The inspector's report links to both. Nobody retypes anything, and a program can follow the whole trail.

## "How do I know I did it right?"

This is the part I care about as a contributor. Gemara's schemas are written in [CUE](https://cuelang.org/), and checking a file against them is one command:

```bash
cue vet -c -d '#ControlCatalog' ./ my-controls.yaml
```

If it prints nothing, the file is valid. All six example files on this page pass that check. Here is what happens when you break one on purpose:

| What I broke | What CUE said |
| --- | --- |
| Set the evaluation log `result` to `Banana` | `conflicting values "Failed" and "Banana"`, because only the allowed results are accepted |
| Added a made-up field `xcontrols` to the control catalog | `xcontrols: field not allowed` |
| Wrote `controls: []` (an empty list) | `incompatible list lengths (0 and 1)`, because at least one control is required |

That last one is exactly what my own contribution to Gemara tests: a small negative fixture proving an empty list is rejected. A rule that is never tested is only a hope.

**A passing check does not mean the rules are wise.** It only means the file has the right shape. "Keep the freezer at 30 degrees" would validate fine. People still have to think.

## Try it yourself

The six files live next to this page, so you can download them and run the command above:

- [l1-guidance.yaml](../../gemara-ice-cream/l1-guidance.yaml), `#GuidanceCatalog`
- [l2-controls.yaml](../../gemara-ice-cream/l2-controls.yaml), `#ControlCatalog`
- [l3-policy.yaml](../../gemara-ice-cream/l3-policy.yaml), `#Policy`
- [l5-eval.yaml](../../gemara-ice-cream/l5-eval.yaml), `#EvaluationLog`
- [l6-enforcement.yaml](../../gemara-ice-cream/l6-enforcement.yaml), `#EnforcementLog`
- [l7-audit.yaml](../../gemara-ice-cream/l7-audit.yaml), `#AuditLog`

You need the [`gemaraproj/gemara`](https://github.com/gemaraproj/gemara) repository checked out and `cue` installed. Run the command from the repository root.

Try changing a number, breaking a field name, or deleting a required line, and read what CUE says. That is the fastest way to learn what Gemara expects.

## How I checked this

I am a newcomer contributor, not a Gemara maintainer. I validated the six example files with `cue vet` against the `gemaraproj/gemara` schemas at `main`, and the wording of the seven layers follows the [model pages](https://gemara.openssf.org/model/). Gemara moves quickly, so check the linked sources before relying on a detail.

## Where to go next

- The [model pages](https://gemara.openssf.org/model/) for the official wording of each layer.
- The [`gemaraproj/gemara` repository](https://github.com/gemaraproj/gemara), especially `CONTRIBUTING.md` and the `test/test-data` folder, which is full of good and bad example files.
- My longer technical write-up, [Understanding Gemara](../understanding-gemara/index.html).
