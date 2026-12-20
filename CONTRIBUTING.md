# Contributing

Thank you for helping! Bug reports, setup questions, documentation fixes and code are all welcome.

## Reporting problems

- **Bugs and setup questions:** open an issue and pick a template.
- **Security problems:** please report them privately, see [SECURITY.md](SECURITY.md).
- Never post kids' names, sync keys, PINs or passwords in an issue.

## Changing the code

1. Fork the repository and create a branch.
2. Install [Node.js](https://nodejs.org) 22.13 or newer. There are no other dependencies.
3. Run `npm run demo` to see the app, and `npm test` for the tests. See [docs/development.md](docs/development.md)
   for how the code is organised.
4. Keep changes focused, add or update tests, and update the docs and the **Unreleased** section of
   [CHANGELOG.md](CHANGELOG.md) when people will notice the change.
5. Open a pull request. The tests run automatically on Windows, macOS and Linux.

## Principles

Please keep these, they are what make the project easy for a masjid to run:

- **No npm dependencies** and no build step.
- **Runs offline** on one small PC; the internet is only for the clock, registrations and updates.
- **No email credentials or personal data leave the masjid's own accounts.** The kiosk PC only reads
  the kids list.
- **Kids are registered only through the form and sheet**, not on the admin pages.
- **Plain language** in the screens and guides: they are used by volunteers, parents and kids.
