Gemara is an OpenSSF project that describes governance, risk and compliance (GRC) work as a seven-layer model and expresses its documents as CUE schemas, with SDKs for Go, Python and React. The idea is to give every control, requirement, result and finding a stable identifier and a schema, so tools can validate them and link them together.

My contributions here are small: a release-workflow fix (#684), a Dependabot configuration fix (#710, from issue #702), and Windows line-ending failures on a fresh checkout, which I reported as issue #721, with a two-line `.gitattributes` fix in PR #751 (open).

I wrote two articles on dev.to while learning it. The first covers the model, why CUE, the artifact types, and a validated walkthrough of a small control catalog, including what validation does not prove. The second is about the Windows failures above.

**[Understanding Gemara: Its Model, Schemas, and Your First Control Catalog](https://dev.to/ipsitapp8/understanding-gemara-its-model-schemas-and-your-first-control-catalog-2f9b)**

**[Three checks failed before I changed anything](https://dev.to/ipsitapp8/three-checks-failed-before-i-changed-anything-hn3)**
