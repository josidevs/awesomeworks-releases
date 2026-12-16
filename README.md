# AwesomeWorks releases

The public record of every [AwesomeWorks](https://www.awesomeworks.dev) launcher release.

Each [release](../../releases) here holds two files:

- **`SHA256SUMS.txt`**: the SHA-256 of each installer, under the name the website serves it by.
- **`update.json`**: the signed record of the release. Every installed launcher checks this record's Ed25519 signature
  before it installs an update, and the record names the installer's size and SHA-256.

## Why it is here

The download page shows the installer's hash, but that hash comes from the same website as the file. This record is
kept somewhere else, so a file that was swapped on the website, or a release that was never signed off, does not match
it. Immutable releases are turned on for this repository: once an entry is published, its files and its tag cannot be
changed. A fix is always a new version.

## Check a download

In PowerShell, from your download folder:

```powershell
Get-FileHash .\AwesomeWorks-Setup-<version>.exe -Algorithm SHA256
```

On macOS or Linux:

```sh
shasum -a 256 AwesomeWorks-Setup-macOS.sh
```

The result must be the hash listed for that version here. If it is not, do not run the file, and tell us on the
AwesomeWorks Discord server.

## The daily watch

Once a day, [`watch.mjs`](watch.mjs) downloads the installer the website offers and compares it with the newest entry
here. It also checks that the release the game service publishes is that same entry. A mismatch fails the
[watch workflow](../../actions/workflows/watch.yml).
