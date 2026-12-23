# Operator checklist

Things only a person with the accounts can do. Do the first three now: everything waits on
them. Never paste a token into a chat or commit it.

- [ ] **Host machine.** A laptop or VM that stays awake and online for 6h30m or more, with
      Node 22.18+ and git. Turn sleep off. A cloud coding session does not qualify.
- [ ] **Tirion.** Install it on that machine from the official repository
      (`tirioncode/tirion` on GitHub), sign in (`tirion auth set <provider>`), and run one
      headless prompt in an empty folder. In its settings, set
      `hide_credentials_from_commands = true` under `[permissions.shell_sandbox]`.
- [ ] **SonarQube Cloud.** Sign in with GitHub, import `nightwatch`, and add the scanner
      token as the repository secret `SONAR_TOKEN`. Turn automatic analysis off if CI does
      the scan.
- [ ] **Demo target.** A new public repository `nightwatch-demo-target`, imported into
      SonarQube Cloud too.
- [ ] **GitHub token.** Fine-grained, limited to the demo target: contents and pull requests
      read/write; checks, commit statuses and actions read.
- [ ] **Branch protection** on both default branches: required CI and Sonar checks, review
      required, no force push. Do this after the first CI run, so the check names exist.
- [x] **License.** MIT, in `LICENSE`.
- [x] **Planning documents on `main`.**
- [ ] **Code on `main`.** Judges and the quality gate look at `main`, not the development branch.
- [ ] **Runner config.** Copy `nightwatch.config.example.json` to `nightwatch.config.json`, then
      `npm run preflight`.
- [ ] **Register** on the hackathon page, if you have not.
- [ ] **Submission extras.** Feedback form, `runs/` log in the repo, Omega star and social
      posts if you want those prizes.
