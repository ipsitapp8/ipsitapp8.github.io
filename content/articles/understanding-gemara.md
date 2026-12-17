---
title: Understanding Gemara: Its Model, Schemas, and Your First Control Catalog
category: Technical article
description: What Gemara's seven-layer model, CUE schemas and SDKs look like to a newcomer, with a validated walkthrough and a note on what validation does not prove.
date: 2026-12-14
status: published
url: https://dev.to/ipsitapp8/understanding-gemara-its-model-schemas-and-your-first-control-catalog-2f9b
site: dev.to
minutes: 7
project: gemaraproj
---
> **Draft, not an official project document.** I am a newcomer contributor, not a Gemara maintainer. Facts below were checked against `gemaraproj/gemara` at `main` (commit `266eeb5`), `go-gemara` at `3ef3eef`, the published schema module `v1.6.0`, and `cue` v0.15.1, on 10–11 December 2026. Gemara is moving quickly, so check the linked sources before relying on any detail.

## Introduction

Governance, risk and compliance (GRC) is how an organization decides what is allowed (governance), what could go wrong and how much of it is acceptable (risk), and how it shows it did what it said (compliance). In software that looks like "every change goes through a pull request", "dependencies are scanned", or "production access requires a second factor".

Traditionally these rules live in PDFs, spreadsheets and wikis. That makes automation hard. A sentence like "access to production must be restricted" has no stable identifier, so a scanner cannot say *which* requirement it checked. Nothing verifies that a policy only cites controls that exist. Every tool also reports results in its own shape, so an auditor ends up collecting screenshots.

[Gemara](https://github.com/gemaraproj/gemara), an OpenSSF project, tries to fix this by turning those documents into structured data. Its README describes it as "a standardized, machine-readable data model" built on CUE schemas. This article walks through what I learned reading the repository, running its tools and sending a few small contributions.

## Understanding the Gemara model

The [model](https://gemara.openssf.org/model/) splits compliance work into seven layers:

- **Definition layers (1–3)** produce documents: Layer 1 vectors and guidance, Layer 2 threats and controls, Layer 3 risk and policy.
- **Layer 4, sensitive activities**, is the "actions that might introduce risk": building software, running a service, handling data. It has no artifact of its own.
- **Measurement layers (5–7)** produce timestamped logs: Layer 5 evaluation, Layer 6 enforcement, Layer 7 audit and continuous monitoring.

```mermaid
flowchart TB
  subgraph DEF["Definition layers: produce documents"]
    L1["Layer 1: Vectors and Guidance<br/>VectorCatalog, GuidanceCatalog, PrincipleCatalog"]
    L2["Layer 2: Threats and Controls<br/>CapabilityCatalog, ThreatCatalog, ControlCatalog"]
    L3["Layer 3: Risk and Policy<br/>RiskCatalog, Policy"]
  end

  L4(["Layer 4: Sensitive activities<br/>no artifact; actions that might introduce risk"])

  subgraph MEAS["Measurement layers: produce timestamped logs"]
    L5["Layer 5: Intent and Behavioral Evaluation<br/>EvaluationLog"]
    L6["Layer 6: Preventive and Remediative Enforcement<br/>EnforcementLog"]
    L7["Layer 7: Audit and Continuous Monitoring<br/>AuditLog"]
  end

  L1 -->|"referenced by"| L2
  L2 -->|"imported by"| L3
  L3 -->|"defines what is acceptable"| L4

  L5 -.->|"inspects"| L4
  L5 -.->|"tests conformance with"| L3
  L5 -->|"noncompliance findings"| L6
  L7 -.->|"reviews"| L5
  L7 -.->|"reviews"| L6
```

*(Diagram is my own summary of the model pages.)*

Each layer builds on the one below. The model's own example is that a Layer 5 evaluation tests conformance with a Layer 3 policy, which is informed by Layer 2 controls. That reverses the document-centric habit of writing a policy first and listing controls inside it. The model's reasoning is that a policy cannot be evaluated until the controls it relies on are written.

Why separate definitions from measurements? This part is my reading, not the project's wording. A definition is written once, reviewed and reused: one control catalog can be imported by many policies. A measurement is tied to one target at one moment, and there will be many of them. Splitting the two lets a scanner emit only Layer 5 logs that point at requirement ids defined elsewhere, without redefining anything. The model is also deliberately stable: the website says it is "closed to modification" under ADR-0008, so change happens in the schemas and tools.

## Understanding Gemara's three components

The [home page](https://gemara.openssf.org/) names three components:

1. **The Model**: the seven layers above, a conceptual framework.
2. **The Schemas**: CUE definitions in the [`gemaraproj/gemara`](https://github.com/gemaraproj/gemara) repository, published as the CUE module `github.com/gemaraproj/gemara@v1`.
3. **The SDKs**: Go, Python and React libraries. I only looked at Go.

They are separate because they change at different speeds. The model rarely changes. The schemas evolve under a compatibility gate: [CONTRIBUTING.md](https://github.com/gemaraproj/gemara/blob/main/CONTRIBUTING.md#schema-compatibility) says CI compares each change with the latest released `v1` and fails on a backward-incompatible one. The SDKs follow the schemas: the Go types in `go-gemara` start with the header `// Code generated by "cue exp gengotypes"`, so they are derived from the CUE.

## Why CUE?

[CUE](https://cuelang.org/) is a constraint language. One definition describes a document's shape and its rules, and "validate" means checking that the data unifies with the definition. Gemara's schemas lean on this for rules that a plain JSON Schema would struggle to express. The FAQ is explicit that you do not need to *write* CUE to use Gemara: you write YAML and validate it.

Here is the core of the Control Catalog definition (from [`controlcatalog.cue`](https://github.com/gemaraproj/gemara/blob/main/controlcatalog.cue), abridged: comments, Go attributes and the applicability check are trimmed):

```cue
#ControlCatalog: {
	#Catalog
	metadata: type: "ControlCatalog"
	controls?: [#Control, ...#Control]

	if controls != _|_ {
		_uniqueControlIds: {for i, c in controls {(c.id): i}}
		groups: [#Group, ...#Group]
		let _validGroupIds = [for g in groups {g.id}]
		for i, c in controls {
			_groupValidation: "\(i)": _validGroupIds & list.Contains(c.group)
			// ... applicability is checked the same way
		}
	}
}
```

Three things worth reading slowly. `metadata: type: "ControlCatalog"` pins the artifact kind (the allowed kinds are the `#ArtifactType` enum in [`metadata.cue`](https://github.com/gemaraproj/gemara/blob/main/metadata.cue)). `_uniqueControlIds` builds a struct keyed by control id, so a duplicate id would try to unify two different values and fail. `_groupValidation` takes the list of declared group ids and unifies it with `list.Contains(c.group)`, which only succeeds when the control's group is in that list. That is how the schema enforces "every control names a declared group". Definitions are also closed, so a misspelled field name is rejected rather than ignored.

## Exploring Gemara artifacts

The schema status comes from each file's `@gemara(status=...)` attribute; the layer comes from the website's [`schema-nav.yml`](https://github.com/gemaraproj/website/blob/main/schema-nav.yml). Note how many are still `experimental`.

| Artifact | Layer | Status | What it represents | Relates to |
|---|---|---|---|---|
| `GuidanceCatalog` | 1 | experimental | Guidelines from standards, regulations or best practice | Referenced by controls |
| `VectorCatalog` | 1 | experimental | Known attack methods or pathways | Referenced by threats |
| `PrincipleCatalog` | 1 | experimental | Foundational values that guide decisions | Standalone catalog |
| `CapabilityCatalog` | 2 | stable | What a system can do (features, components) | Threats point at capabilities |
| `ThreatCatalog` | 2 | stable | Opportunities for negative impact | Requires capability mappings; optional vector mappings |
| `ControlCatalog` | 2 | stable | Controls with objectives and assessment requirements | Optional mappings to guidelines and threats |
| `RiskCatalog` | 3 | experimental | Risks, categories and appetite | Informed by threats; referenced by policies |
| `Policy` | 3 | experimental | Scoped, time-bound rules an organization adopts | Imports catalogs and guidance; lists mitigated and accepted risks |
| `EvaluationLog` | 5 | stable | Results of assessing controls against a target | Each evaluation names a control and its assessment requirements |
| `EnforcementLog` | 6 | experimental | Actions taken on noncompliance | Findings map to the requirement, the policy plan and the evaluation entry |
| `AuditLog` | 7 | experimental | Results of an audit against stated criteria | `criteria` mappings; results can carry evidence |

Two more schemas sit across layers: `MappingDocument`, which records how entries in one artifact relate to another, and `Lexicon`, a glossary. Both are experimental.

## A practical walkthrough

**Purpose.** Show one small Control Catalog, validate it, break it, and be clear about what validation proves. **This file is my own illustration. It is not in the Gemara repository and is not an official control.** I based it on a release-workflow fix I contributed (more below).

```yaml
title: Example Release Controls
metadata:
  id: EXAMPLE.REL
  type: ControlCatalog
  gemara-version: "1.6.0"
  version: 0.1.0
  description: Two release-pipeline controls, written to illustrate the Gemara schema.
  author:
    id: example-author
    name: Example Author
    type: Human
  applicability-groups:
    - id: release-pipeline
      title: Release pipeline
      description: Jobs that build and publish release artifacts.
groups:
  - id: EXAMPLE.REL.INTEGRITY
    title: Release integrity
    description: Controls that tie published artifacts to the source they claim to come from.
controls:
  - id: EXAMPLE.REL.CTL01
    title: Publish from the tagged source
    objective: |
      Make sure every published artifact is built from the source that the
      release tag points to.
    group: EXAMPLE.REL.INTEGRITY
    assessment-requirements:
      - id: EXAMPLE.REL.CTL01.AR01
        text: Each publish job MUST check out the release tag it publishes.
        applicability: [release-pipeline]
  - id: EXAMPLE.REL.CTL02
    title: Review changes to release configuration
    objective: |
      Keep release workflow changes from landing without a second pair of eyes.
    group: EXAMPLE.REL.INTEGRITY
    assessment-requirements:
      - id: EXAMPLE.REL.CTL02.AR01
        text: Changes to release workflows MUST be merged through a reviewed pull request.
        applicability: [release-pipeline]
```

**The CUE side.** A control needs `id`, `title`, `objective`, `group` and at least one assessment requirement; each requirement needs `id`, `text` and a non-empty `applicability` list, and every value in it must be declared in `metadata.applicability-groups`. That is the abridged `#ControlCatalog` above plus `#Control` and `#AssessmentRequirement` in the same file.

**Validate** against the published module (needs network on first run) or a local checkout of the schemas:

```bash
cue vet -c -d '#ControlCatalog' github.com/gemaraproj/gemara@v1.6.0 release-controls.yaml
cue vet -c -d '#ControlCatalog' . release-controls.yaml   # from inside a gemara checkout
```

`-d` picks the definition to check against, and `-c` requires the result to be fully concrete. On success, `cue vet` prints nothing and exits 0. (I ran both commands; the website's [first-control-catalog tutorial](https://gemara.openssf.org/tutorials/first-control-catalog/) uses the same pattern.)

Now change the second control's group to `EXAMPLE.REL.INTEGRTY`. CUE reports (paths shortened):

```text
_groupValidation."1": invalid value ["EXAMPLE.REL.INTEGRITY"] (does not satisfy list.Contains("EXAMPLE.REL.INTEGRTY")):
    .../controlcatalog.cue:28:47
    ./release-controls.yaml:35:12
```

Read it from the outside in: `_groupValidation."1"` is the check that failed, for control index 1 (the second one). The bracketed list is the set of groups the catalog *declares*, and the value in `Contains(...)` is the one it could not find. The last line points to the YAML line. The YAML was syntactically fine; a plain linter would not have noticed the dangling reference.

**What success establishes:** the file is the right kind of artifact; required fields are present with the right types; ids are unique; every control's group and every requirement's applicability refers to something declared in the same file; no unknown fields. **What it does not establish**, and I tested the first two: `gemara-version: "banana"` passes, and replacing a requirement's text with `Be good.` passes. It also says nothing about whether the controls are the *right* ones, whether any real system satisfies them (that is what Layer 5 evaluation logs are for), or how references to other artifacts are checked, since this example has none.

## Understanding the developer ecosystem

- **Schemas repo** holds the CUE, the test fixtures, and a Go tool under `cmd/`. Every file under `test/test-data/` has a row in `fixtures.yaml` saying whether it should validate, and, if not, which error text it should produce.
- **[go-gemara](https://github.com/gemaraproj/go-gemara)** provides Go types generated from the CUE, `gemara.Load[T]` for reading YAML or JSON, converters to OSCAL and Markdown (`gemaraconv`), OCI bundling, and an `oscalexport` CLI.
- **[gemara-mcp](https://github.com/gemaraproj/gemara-mcp)** is an MCP server. Its README lists two tools, `validate_gemara_artifact` and `migrate_gemara_artifact`, resources such as `gemara://schema/definitions`, and, in its artifact mode, wizard prompts for threat and control catalogs.
- **[awesome-gemara](https://github.com/gemaraproj/awesome-gemara)** is the ecosystem map the README points to.

One finding I would not have guessed. I wrote a short Go program that calls `gemara.Load[gemara.ControlCatalog]` and prints each control's group. It loaded the dangling-group file and the misspelled-field file **without error**. Reading `loaders.go` and `internal/codec` explains why: `Load` decodes YAML or JSON into the generated types and deliberately ignores unknown fields so newer artifacts still load. I grepped the repo and found no function that runs the CUE schema. So if you build a tool that consumes artifacts, validate first (with `cue vet` or the MCP tool) and decode second. Versions matter too: at the time of writing the latest releases were schemas `v1.6.0`, go-gemara `v0.13.0` and gemara-mcp `v0.6.0`, so I would not assume the SDKs are as settled as the stable schemas.

## Exploring Gemara as a contributor

My approach to an unfamiliar project is to read what it already says before changing anything. For Gemara that meant the README, CONTRIBUTING.md, the model pages, then the schema files and the fixtures. The fixtures were the most useful teacher: a `good-*.yaml` file shows a valid artifact, and a `bad-*.yaml` file shows (in most cases) one broken rule, with the expected error text recorded in `fixtures.yaml`.

Understanding the model before touching a schema matters, because a schema change is a change to a public contract. CONTRIBUTING.md says a CI gate compares schemas against the latest `v1` release, and that a deliberate break needs either a major-version bump or a reviewed `.oasdiff-allow` entry. Reading the model first tells you *why* a field exists, which tells you whether removing or renaming it is safe.

Reproduce before proposing. Three small items from my own experience, described for what they taught me:

- **[PR #684](https://github.com/gemaraproj/gemara/pull/684)** (merged): the release workflow's `publish-cue` job did not check out the release tag, while the neighbouring job did. I added the ref after comparing the two jobs. I could not run a release, and the PR said so.
- **[Issue #702](https://github.com/gemaraproj/gemara/issues/702) / [PR #710](https://github.com/gemaraproj/gemara/pull/710)** (merged): Dependabot was configured for paths that no longer exist, so the real Go modules were not being updated. A maintainer asked me to also ignore `cuelang.org/go`, because upgrading CUE has to be coordinated with CI. I checked that the file parsed; I did not run Dependabot itself.
- **[Issue #721](https://github.com/gemaraproj/gemara/issues/721)** (open): on Windows with Git's default `core.autocrlf=true`, several documented checks fail on a clean checkout, per the report. An earlier PR on the topic had been closed with a request for an issue first, so I opened an issue. I did that investigation with an AI coding assistant and said so there. It is not fixed, and I have not yet re-run it myself or tested the suggested `.gitattributes` fix.

None of this is impressive on its own. The common thread is reading the history first and saying exactly what I did and did not verify.

## What could make the developer experience better?

These are observations from my own exploration, not claims about project deficiencies, and I would check each with the maintainers first.

- **Say what `Load` does and does not check.** The go-gemara README shows `Load` without stating that it performs no schema validation. One sentence plus a pointer to `cue vet` or the MCP tool could save a newcomer the surprise I had.
- **Which module version is "current"?** The go-gemara README links the CUE module as `gemara@v0`, while the schemas repository is `@v1` and the tutorial uses `v1.6.0`. This may be entirely intentional; I would simply ask.
- **Seed a troubleshooting guide from the fixtures.** `fixtures.yaml` already pairs many broken files with the error text they produce. The tutorial teaches one error well; a "common errors" page could cover more.
- **More runnable end-to-end examples.** The FAQ describes a full scenario from controls to audit. I have not read every how-to, so I do not know whether a small, linked, runnable set across layers exists; that is a question for the maintainers.
- **Cross-platform onboarding.** Issue #721 is one example of environment differences that only show up on a contributor's machine.

## Conclusion

The idea that makes Gemara interesting to me is small: give every control, requirement, result and finding a stable identifier and a schema, and then evaluation, enforcement and audit can point at definitions instead of at prose. The engineering follows from that: CUE rules for references and uniqueness, a compatibility gate on a public contract, fixtures that record expected errors, and SDKs generated from the schemas. It is also honestly unfinished, since many schemas are still experimental and the SDKs are pre-1.0.

If you want to try it, the shortest route is the [first-control-catalog tutorial](https://gemara.openssf.org/tutorials/first-control-catalog/), then the fixtures in `test/test-data/`, then CONTRIBUTING.md. Questions go in the `#gemara` channel on OpenSSF Slack, as the README says.

## References

- Repository: <https://github.com/gemaraproj/gemara> ([README](https://github.com/gemaraproj/gemara/blob/main/README.md), [CONTRIBUTING.md](https://github.com/gemaraproj/gemara/blob/main/CONTRIBUTING.md))
- Website: <https://gemara.openssf.org/> ([model](https://gemara.openssf.org/model/), [schema reference](https://gemara.openssf.org/schema/), [FAQ](https://gemara.openssf.org/faq/), [tutorial](https://gemara.openssf.org/tutorials/first-control-catalog/))
- Website source (`schema-nav.yml`): <https://github.com/gemaraproj/website>
- Go SDK: <https://github.com/gemaraproj/go-gemara>; MCP server: <https://github.com/gemaraproj/gemara-mcp>; ecosystem list: <https://github.com/gemaraproj/awesome-gemara>
- CUE: <https://cuelang.org/>
