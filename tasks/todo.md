# Tasks: Litematic downloads

- [x] Go history export (history.go/history_test.go/main.go): mixed historical fixtures restore exact originals; go test ./... and go vet ./... pass.
- [x] Build preparation (scripts, package scripts, publication filtering): repeated builds prepare complete history and exclude internals; targeted build tests pass.
- [x] Download resolution (api, manifest helper, API tests): current/old revision GET and HEAD preserve bytes and filenames, invalid input fails; real HTTP tests pass.
- [x] Hosting preparation (Vercel/CI, local routing): Go is available and static routing agrees with production configuration; format/types/lint/build checks pass.
- [x] Real data verification: all current and reachable historical litematic blobs download exactly, no images changed.
- [x] Enable archive filters (attributes, archive CI, docs): normalize only after verification; inspect stored blobs and restored worktree; local commits saved.

Checkpoints: review focused diffs after each passing slice; do not activate filters with unresolved download failures.
