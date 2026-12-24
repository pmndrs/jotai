# Contributing

## General Guideline

### Reporting Issues

If you have found what you think is a bug, please [start a discussion](https://github.com/pmndrs/jotai/discussions/new?category=bug-report).

For any usage questions, please [start a discussion](https://github.com/pmndrs/jotai/discussions/new?category=q-a).

### Suggesting New Features

If you are here to suggest a feature, first [start a discussion](https://github.com/pmndrs/jotai/discussions/new?category=ideas) if it does not already exist. From there, we will discuss use-cases for the feature and then finally discuss how it could be implemented.

### Committing

We are applying [conventional commit spec](https://www.conventionalcommits.org/en/v1.0.0/) here. In short, that means a commit has to be one of the following types:

Your commit type must be one of the following:

- **feat**: A new feature.
- **fix**: A bug fix.
- **refactor**: A code change that neither fixes a bug nor adds a feature.
- **chore**: Changes to the build process, configuration, dependencies, CI/CD pipelines, or other auxiliary tools and libraries.
- **docs**: Documentation-only changes.
- **test**: Adding missing or correcting existing tests.

If you are unfamiliar with the usage of conventional commits,
the short version is to simply specify the type as a first word,
and follow it with a colon and a space, then start your message
from a lowercase letter, like this:

```
feat: add a 'foo' type support
```

You can also specify the scope of the commit in the parentheses after a type:

```
fix(react): change the 'bar' parameter type
```

### Development

If you would like to contribute by fixing an open issue or developing a new feature you can use this suggested workflow:

#### General

1. Fork this repository.
2. Create a new feature branch based off the `main` branch.
3. Follow the [Core](#Core) and/or the [Documentation](#Documentation) guide below and come back to this once done.
4. Run `pnpm run fix:format` to format the code.
5. Git stage your required changes and commit. (review the commit guidelines below)
6. Start or continue the relevant discussion, share your fork branch, and wait for maintainer guidance. We don't accept direct PRs, but a maintainer may open a PR from your fork branch for review.

##### Core

1. Run `pnpm install` to install dependencies.
2. Create failing tests for your fix or new feature in the [`tests`](./tests/) folder.
3. Implement your changes, following the [Coding Style](#coding-style) guide below.
4. Run `pnpm run build` to build the library. _(Pro-tip: `pnpm run build-watch` runs the build in watch mode)_
5. Run the tests by running `pnpm run test` and ensure that they pass.
6. You can use `pnpm link` to sym-link this package and test it locally on your own project. Alternatively, you may use CodeSandbox CI's canary releases to test the changes in your own project. (requires a PR to be created first)
7. Follow step 4 and onwards from the [General](#General) guide above to bring it to the finish line.

### Coding Style

Keep changes focused and code direct. Where the surrounding code follows a different style, match it. This does not apply to inline comments: existing ones do not justify adding more.

#### Scope and Design

- Prefer a simpler supported contract when applications have a straightforward workaround. Before adding coordination or recovery, decide whether Jotai needs to guarantee the behavior, and document intentional limitations.
- Fix behavior in the layer that owns it. Do not spread a special case across unrelated modules.
- Do not combine a bug fix with an unrelated refactor. Prefer a readable diff over either the fewest changed lines or a broad cleanup.
- Do not expand the task to improve nearby code. In production code you are already changing, fix trivial misleading names and remove misleading or redundant comments. In tests, avoid unrelated cleanup.
- Do not add a public option, generic abstraction, or compatibility layer for one exceptional case.
- Repetition alone is not a reason to refactor. A small helper, such as `isPromiseLike`, can repeat across modules while its copies stay consistent and readable.
- Prefer fewer concepts. Every new name, file, or type should represent a distinction the code needs, not make the design look complete or symmetric.
- Split a module only at a real boundary, not to move one small helper into its own file.
- Preserve existing ordering and other observable contracts unless changing them is the purpose of the change.
- Validate external input at its boundary. Do not add guards for states that types or invariants already exclude.
- Keep `jotai/vanilla` independent from React.

#### Implementation

- Prefer direct control flow, early returns, and native platform APIs.
- Use `const` unless a binding must be reassigned. Local mutation of an array, map, set, or result object is fine when it makes the algorithm clearer.
- Do not create a wrapper that only supplies fixed arguments to another function.
- Extract a helper when it owns a meaningful operation or invariant, not merely to shorten the caller.
- Do not add refs, contexts, flags, or other coordination state that duplicates what the control flow already expresses.
- Return a plain value when callers do not need to distinguish outcomes. Use a discriminated union when they branch on its states.
- Prefer plain functions and objects. Use a class only when a framework or platform requires it.
- Use recursion when the problem is naturally recursive and the call depth is safe.
- Use `function` declarations for public functions. For other functions, follow the form the file already uses, and prefer `const` arrow functions in a new file.
- Bundle size matters. Minifiers shorten local names but usually keep property names, so positional parameters, tuples, and one-letter property names can be deliberate. Do not convert them for style alone.

#### Naming

- Give one concept one name, and use it across variables, properties, types, and filenames. Do not introduce a synonym for an established term.
- Name functions with verbs. Hooks start with `use`, and a function that creates an atom can be named for that atom, such as `atomWithReset`.
- Name operations and results, not stages in the control flow. Avoid helpers and variables that only narrate the current step.
- Use full words in public APIs and outer scopes, such as `options` rather than `opts`. Inner scopes may use short names.
- Start the name of an unstable API with `unstable_`, and the name of an API meant only for Jotai libraries with `INTERNAL_`.
- Avoid shadowing an outer binding. For example, name a parameter `anAtom` in a module that imports `atom`.
- Import a binding under its exported name. Rename an import only to resolve a real collision or to drop an `INTERNAL_` or `unstable_` prefix or a revision suffix.
- Export a binding only when another module imports it or a package entry point exposes it.
- Name a module after its main export, such as `useAtomValue.ts`.

#### TypeScript

- Prefer inference for local implementation details and explicit types for public contracts or important boundaries.
- Prefer `unknown` to `any`. Narrow values before using them.
- Prefer type aliases. Use interfaces for public types that users or libraries may extend or augment, such as `Atom`.
- Keep casts narrow. Do not weaken types throughout the caller to satisfy one integration point.
- Use `import type` for type-only imports.

#### Comments

Before adding a comment, look for a better home, in this order:

1. A name: rename the binding, constant, or function, or split the function.
2. A test: an edge case that a regression test pins down needs no comment.
3. The [`docs`](./docs/) folder: motivation and design belong there.
4. The commit message: anything about how the code changed.

- Comment only what none of these homes can carry, such as why a branch exists, which invariant the code relies on, or which external behavior forces a workaround. Fitting one of these is required, not sufficient.
- Do not explain code that is not there. Why something was removed or is not done belongs in the commit message, and a regression test should guard it.
- Write for the code as it stands. Words like "still", "no longer", or "instead" often mean that a comment describes the change, not the code.
- Keep a comment to one line, rarely two.
- Do not restate a name or type, in a comment or in JSDoc, and do not repeat the same fact in multiple places.
- Describe a one-letter property with JSDoc where its type is declared, because its name cannot explain it.
- Document public APIs in the [`docs`](./docs/) folder. If you also add JSDoc, explain what a caller must know, not how the implementation works.
- `TODO`, `FIXME`, and `HACK` are acceptable when they describe an unresolved issue. Remove them only when the issue is resolved.
- Tests may comment more freely, for example to explain a scenario or what an assertion guards.

### Pull Requests

We don't accept direct pull requests from contributors. Please use a discussion to report bugs, ask questions, or propose features, and share a branch from your fork when a maintainer asks for code.

If a maintainer opens a pull request from your fork branch, please try to keep it focused in scope and avoid including unrelated commits.

When a pull request is opened from your fork branch, we'll try to get back to you as soon as possible. We may suggest some changes or request improvements, therefore, please check ✅ ["Allow edits from maintainers"](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/creating-a-pull-request-from-a-fork) on your PR.

## Jotai-specific Guideline

##### Documentation

1. Navigate to the [`website`](./website/) folder. (e.g., `cd website`)
2. Run `pnpm install` to install dependencies in the `website` folder.
3. Run `pnpm run dev` to start the dev server.
4. Navigate to [`http://localhost:9000`](http://localhost:9000) to view the documents.
5. Navigate to the [`docs`](./docs/) folder and make necessary changes to the documents.
6. Add your changes to the documents and see them live reloaded in the browser.
7. Follow step 4 and onwards from the [General](#General) guide above to bring it to the finish line.

Thank you for contributing! :heart:
