/**
 * CLI used by publish-check / publish-merge "Resolve Netlify deploy preview".
 * Reads STATUS_JSON from the environment and prints "yes" or "no".
 *
 * Prefer this over an inline heredoc in workflow YAML: indented heredoc
 * terminators are easy to break and bash then never finds the end marker.
 *
 * Usage:
 *   STATUS_JSON='{"state":"success",...}' node scripts/check-trusted-netlify-preview.mjs
 */
import process from 'node:process'
import { isTrustedNetlifyPreviewStatus } from './publish-qa-checks.mjs'

const status = JSON.parse(process.env.STATUS_JSON || 'null')
process.stdout.write(isTrustedNetlifyPreviewStatus(status) ? 'yes' : 'no')
