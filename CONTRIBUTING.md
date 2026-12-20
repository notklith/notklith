# Contributing to Noklith

Thank you for your interest in contributing to Noklith! This document provides guidelines and instructions for contributing to the project.

## Code of Conduct

- Be respectful and inclusive
- Focus on constructive feedback
- Help maintain a welcoming environment for all contributors

## Development Setup

### Prerequisites

- **Node.js 24+** (use `nvm` or `volta` for version management)
- **PostgreSQL 18** (or use Docker Compose for local development)
- **Git** with SSH keys configured

### Local Environment

```bash
# Clone the repository
git clone git@github.com:your-org/noklith.git
cd noklith

# Install dependencies (API service)
cd apps/api
npm ci --ignore-scripts

# Run type checks
npm run check

# Run tests
npm test

# Start development server with fixture data
npm run dev:fixture
```

The fixture mode runs a complete API server with embedded PostgreSQL (PGlite) and synthetic data. No wallet or blockchain connection required.

## Project Structure

```
noklith/
├── apps/api/          Backend service (Fastify, PostgreSQL, TypeScript)
├── apps/web/          Website and dashboard (static build)
├── packages/          Shared contracts and types
├── docs/              Architecture and API documentation
└── deploy/            Production deployment configuration
```

## Development Workflow

### 1. Create a Branch

```bash
git checkout -b feature/your-feature-name
# or
git checkout -b fix/issue-description
```

Use descriptive branch names:
- `feature/account-recovery-flow`
- `fix/card-status-race-condition`
- `docs/update-funding-guide`

### 2. Write Code

Follow existing patterns:
- **Money is never a float**: use integer cents as strings (`"1050"`) or bigints
- **Idempotency keys**: all state mutations require `Idempotency-Key` header
- **Transaction boundaries**: keep DB transactions small and explicit
- **No secrets in code**: use environment variables and `.env.example` templates

### Code Style

The project uses:
- **TypeScript strict mode** with `noUncheckedIndexedAccess`
- **ESLint** for linting (run `npm run lint`)
- **Prettier** for formatting (run `npm run format`)
- **TAP** for testing (write tests in `*.test.ts` files)

Type check before committing:
```bash
npm run check
```

### 3. Write Tests

Every feature or bug fix should include tests:

```typescript
import { test } from 'node:test';
import { strict as assert } from 'node:assert';

test('card load creates escrow load with proper expiry', async (t) => {
  const db = await createTestDb(t);
  const { cardDeskService } = await buildTestServices(db);
  
  const quote = await cardDeskService.createQuote({ 
    cardId: 'test-card',
    productId: 'prod-50-usd',
    idempotencyKey: 'load-123'
  });
  
  assert.equal(quote.state, 'ESCROWED');
  assert.ok(quote.acceptBy > Date.now());
});
```

Run tests:
```bash
npm test                              # PGlite (fast, no setup)
TEST_POSTGRES_URL=postgresql://... npm test  # Real PostgreSQL (concurrency tests)
```

### 4. Update Documentation

If your change affects the API, state machines, or deployment:
- Update relevant files in `docs/`
- Update API route comments and type definitions
- Add migration notes if schema changes

### 5. Commit

Write clear commit messages:
```
feat(card-desk): add refund deadline enforcement

- Add CHECK constraint for 72-hour window
- Transition to REFUNDED after deadline
- Update confirmer to call refund on timeout

Closes #42
```

Commit message format:
- `feat(scope): description` - new feature
- `fix(scope): description` - bug fix
- `docs(scope): description` - documentation only
- `test(scope): description` - test updates
- `chore(scope): description` - maintenance tasks

### 6. Push and Create Pull Request

```bash
git push origin feature/your-feature-name
```

Then open a PR on GitHub with:
- **Clear title** (< 70 characters)
- **Description** of what changed and why
- **Testing notes**: what was tested, what edge cases were covered
- **Breaking changes**: if any, explain migration path

## Pull Request Guidelines

### Before Submitting

- [ ] TypeScript type check passes (`npm run check`)
- [ ] All tests pass (`npm test`)
- [ ] Code follows existing patterns
- [ ] New features have tests
- [ ] Documentation is updated
- [ ] No secrets or `.env` files in commit
- [ ] Commit messages are clear

### Review Process

1. CI checks must pass (type check, tests, lint, security scan)
2. At least one maintainer approval required
3. All review comments addressed
4. Squash merge to `main` (maintainer will handle)

## Common Tasks

### Adding a Migration

```bash
cd apps/api
npm run migrate:create your-migration-name
# Edit the new file in src/db/migrations/
npm run migrate    # Apply locally
npm test           # Verify tests pass
```

Migrations must:
- Be reversible (or documented as one-way)
- Include rollback instructions in a comment
- Not break existing code during deployment

### Adding an API Route

1. Define contract in `packages/api-contracts/src/`
2. Implement handler in `apps/api/src/routes/`
3. Add tests in `apps/api/src/routes/*.test.ts`
4. Update `docs/api.md` with route documentation

### Updating Dependencies

```bash
npm audit                    # Check for vulnerabilities
npm update                   # Update within semver ranges
npm ci --ignore-scripts      # Verify clean install
npm test                     # Verify tests pass
```

Always use `--ignore-scripts` for security (prevents arbitrary code execution during install).

## Security

### Reporting Vulnerabilities

**Do not open public issues for security vulnerabilities.**

Contact the maintainers privately at [security@noklith.com](mailto:security@noklith.com) with:
- Description of the vulnerability
- Steps to reproduce
- Potential impact
- Suggested fix (if any)

### Security Checklist

- [ ] No API keys, private keys, or secrets in code
- [ ] User input is validated and sanitized
- [ ] SQL uses parameterized queries (no string concatenation)
- [ ] Authentication/authorization checks are present
- [ ] Rate limiting is applied to public endpoints
- [ ] Sensitive data is encrypted at rest and in transit

## Testing Philosophy

- **Unit tests**: individual functions, state transitions, validation logic
- **Integration tests**: API routes with database, authentication, error cases
- **Concurrency tests**: row locks, race conditions (require real PostgreSQL)
- **Smoke tests**: end-to-end happy paths

Coverage is not a goal. Test meaningful behavior and edge cases.

## Questions?

- Read the [documentation](docs/)
- Check existing [issues](https://github.com/your-org/noklith/issues)
- Ask in [discussions](https://github.com/your-org/noklith/discussions)

## License

By contributing to Noklith, you agree that your contributions will be licensed under the MIT License.
