# Security

Please report vulnerabilities privately with **Report a vulnerability** on this repository's Security tab, not
in a public issue. You'll get a reply within a few days.

Variance runs on your machine and writes only inside the project you point it at. These are bugs worth reporting:

- Writing a file outside the project, including through a symlink
- Writing into the project's `.git` folder
