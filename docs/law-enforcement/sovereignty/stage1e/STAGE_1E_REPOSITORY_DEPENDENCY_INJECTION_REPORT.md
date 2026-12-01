# Repository dependency injection

**Status: PARTIALLY IMPLEMENTED.**

Created `backend/src/repositories/authority/authorityRepositories.ts` with a typed repository contract, concrete Mongoose adapters and `createAuthorityRepositories(models)`. The factory receives the authority model registry and wires adoption, governance, officer, appointment, assignment, supervisor, role-grant, bootstrap nonce, investigation case and investigation event repositories to those models. Operations include bounded reads, create and validated update with optional explicitly supplied session.

**Important limitation:** existing operational service modules have not yet been fully refactored to consume these repositories. The adapters are used by the authority persistence composition root. Added `createAuthorityServices(repositories)` with injected repository calls for adoption status, hash-linked governance event append, officer appointment/assignment/role scope resolution, and case command-scope reads. Added service-injection tests. The pre-existing adoption/officer/investigation workflow modules have not yet been fully refactored to delegate every operation to these new services. Evidence, custody, audit and notification repository implementations are not part of this cutover. No claim of complete repository DI is made.

