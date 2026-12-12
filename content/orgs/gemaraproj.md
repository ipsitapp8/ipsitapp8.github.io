---
draft: true
---
Gemara is an OpenSSF project that describes governance, risk and compliance (GRC) work as a seven-layer model and expresses its documents as CUE schemas, with SDKs for Go, Python and React. The idea is to give every control, requirement, result and finding a stable identifier and a schema, so tools can validate them and link them together.

My contributions here are small: a release-workflow fix (#684), a Dependabot configuration fix (#710, from issue #702), and an open investigation of Windows line-ending failures on a fresh checkout (#721).

I wrote a longer article while learning it, covering the model, why CUE, the artifact types, and a validated walkthrough of a small control catalog, including what validation does not prove.

**[Read the full article: Understanding Gemara](../../articles/understanding-gemara/index.html)** (draft).
