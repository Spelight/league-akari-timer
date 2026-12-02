# OP.GG Mayhem page fixtures

Public pages retrieved on 2026-12-02:

- https://op.gg/zh-cn/lol/modes/aram-mayhem/twistedfate/build
- https://op.gg/lol/modes/aram-mayhem/ahri/build

The JSON files contain excerpts from the pages' server-rendered Flight stream: route identity,
one champion catalog entry, recommendation tables and their referenced records. Unrelated page
content, advertising and navigation are omitted. Tests reconstruct split script chunks from these
records. Generated module identifiers and CSS classes are not used to identify recommendations.

The website hides build statistics in this mode. Only recommendations actually displayed on its
Mayhem build page are imported; no regular ARAM API response or inferred statistics are included.
These fixtures contain no user account data.
