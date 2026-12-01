# Authority Runtime Architecture

Added a separate `authority.app.ts`, `authority.routes.ts` and `authority.server.ts` entry point. The authority server validates its dedicated URI/database name and readiness flag, then deliberately refuses to listen until KMS, storage, authentication, workers and repositories are certified. It does not import provider `connectDatabase`.
