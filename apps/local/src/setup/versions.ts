export const PACKAGE = "@codual/variance";

const PACKAGE_PREFIX = `${PACKAGE}@`;
const PACKAGE_SPEC = new RegExp(`^${PACKAGE_PREFIX}\\S+$`);
const RELEASE = /^(\d+)\.(\d+)\.(\d+)$/;

/** Whether `spec` names the package at some version. */
export const isPackageSpec = (spec: string) => PACKAGE_SPEC.test(spec);

/** The version a package spec names, or a local build's folder as it is. */
export const versionOf = (spec: string) => spec.replace(PACKAGE_PREFIX, "");

/** Whether both name releases and `version` is a later one than `than`; each is a version or a package spec. */
export function isNewer(version: string, than: string): boolean {
  const [release, other] = [RELEASE.exec(versionOf(version)), RELEASE.exec(versionOf(than))];
  if (release === null || other === null) return false;
  for (let part = 1; part <= 3; part += 1) {
    const difference = Number(release[part]) - Number(other[part]);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

/** What to say when setup leaves a newer Variance in `file` as it is. */
export const newerAlready = (file: string, existing: string, spec: string) =>
  `Variance ${versionOf(existing)} is already set up in ${file} (newer than this setup, ${versionOf(spec)}).`;
