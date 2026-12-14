/**
 * Publish environment policy helpers (N1).
 *
 * Kept free of publish-eligibility / yaml so jobs that only assert the
 * environment (app-token-smoke) can import this without npm ci.
 */

export const PUBLISH_ENVIRONMENT = 'publish'

/**
 * N1: environment `publish` must exist and its custom branch policy must be main-only.
 * @param {{
 *   environment?: { name?: string } | null,
 *   branchPolicies?: { name?: string, type?: string }[],
 *   deploymentBranchPolicy?: { custom_branch_policies?: boolean, protected_branches?: boolean } | null,
 * }} input
 * @returns {{ ok: boolean, reason: string }} whether env publish is main-only
 */
export function assertPublishEnvironment(input) {
  if (!input.environment || input.environment.name !== PUBLISH_ENVIRONMENT) {
    return {
      ok: false,
      reason: `environment "${PUBLISH_ENVIRONMENT}" is missing (referencing it auto-creates with no protections)`,
    }
  }
  const policy = input.deploymentBranchPolicy
  if (!policy || policy.custom_branch_policies !== true) {
    return {
      ok: false,
      reason: `environment "${PUBLISH_ENVIRONMENT}" must use custom deployment branch policies limited to main`,
    }
  }
  const names = (input.branchPolicies || [])
    .map(p => String(p.name || '').toLowerCase())
    .filter(Boolean)
  if (names.length === 0) {
    return {
      ok: false,
      reason: `environment "${PUBLISH_ENVIRONMENT}" has no deployment branch policies (want main only)`,
    }
  }
  const unexpected = names.filter(n => n !== 'main')
  if (unexpected.length) {
    return {
      ok: false,
      reason: `environment "${PUBLISH_ENVIRONMENT}" allows unexpected branches: ${unexpected.join(', ')} (main only)`,
    }
  }
  if (!names.includes('main')) {
    return {
      ok: false,
      reason: `environment "${PUBLISH_ENVIRONMENT}" branch policy must include main`,
    }
  }
  return {
    ok: true,
    reason: `environment "${PUBLISH_ENVIRONMENT}" limited to main`,
  }
}

/**
 * Fetch environment + deployment branch policies for N1.
 * @param {string} repo
 * @param {string} name
 * @param {(args: string[]) => { status: number, stdout: string, stderr: string }} gh
 */
export function fetchEnvironmentPolicy(repo, name, gh) {
  const envRes = gh(['api', `repos/${repo}/environments/${encodeURIComponent(name)}`])
  if (envRes.status === 404) {
    return {
      environment: null,
      deploymentBranchPolicy: null,
      branchPolicies: [],
    }
  }
  if (envRes.status !== 0)
    throw new Error(envRes.stderr || envRes.stdout || 'environment fetch failed')
  const environment = JSON.parse(envRes.stdout || '{}')
  const polRes = gh([
    'api',
    `repos/${repo}/environments/${encodeURIComponent(name)}/deployment-branch-policies`,
  ])
  /** @type {{ name?: string, type?: string }[]} */
  let branchPolicies = []
  if (polRes.status === 0) {
    const pol = JSON.parse(polRes.stdout || '{}')
    branchPolicies = Array.isArray(pol.branch_policies) ? pol.branch_policies : []
  }
  return {
    environment,
    deploymentBranchPolicy: environment.deployment_branch_policy || null,
    branchPolicies,
  }
}
