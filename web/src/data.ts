import normal from '../public/data/normal.json';
import tamper from '../public/data/tamper.json';
import revoke from '../public/data/revoke.json';
import forged from '../public/data/forged.json';
import index from '../public/data/index.json';
import synth from '../public/data/synth.json';
import facts from '../public/data/facts.json';
import hist from '../public/data/synth_history.json';

export interface Ev { t: number; k: string; [key: string]: any }
export interface Beat { t: number; title: string; text: string; focus: string[]; kind: 'info' | 'ok' | 'fail' | 'pq' }
export interface Attestation {
  demo_device_key?: string; golden_measurement?: string;
  tile: number; nonce: string; measurement: string; tag: string; t_challenge: number; t_evidence: number; t_decision: number; hw_decision: 'pass' | 'fail';
  why_code: number; hw_expected_tag: string; challenge_to_decision_cycles: number; agree: boolean;
  sw_reference: { mac_matches_hw: boolean; evidence_tag_valid: boolean; measurement_equals_golden: boolean };
  verifier: { status: string; reasons: string[]; replay_status: string;
    token?: { claims: Record<string, unknown>; signature: string; signature_bytes: number; signed_message: string; verified: boolean } };
}
export interface ScenarioData {
  scenario: string; title: string; summary: string; cycles: number; types: Record<string, string>;
  nodes: Record<string, { key: string; name: string; x: number; y: number }>;
  events: Ev[]; uart: Record<string, { t: number; text: string }[]>; attestations: Attestation[]; latency: Record<string, { samples: number; min: number; median: number; max: number }>;
  beats: Beat[]; manifest: { issuer: string; key_id: string; alg: string; signature_bytes: number; body: any; signature: string; signed_message: string; vendor_public_key: string };
  verifier_public_key: string;
}
export const scenarios: Record<string, ScenarioData> = { normal, tamper, revoke, forged } as unknown as Record<string, ScenarioData>;
export const scenarioOrder = ['normal', 'tamper', 'revoke', 'forged'];
export const meta = index as { scenarios: { id: string; title: string; summary: string; cycles: number; events: number; all_hw_sw_agree: boolean }[]; verifier: { alg: string; kem: string; verifier_key_id: string; vendor_key_id: string } };
export const synthesis = synth as { tool: string; target: string; blocks: Record<string, { label: string; lut: number; ff: number; carry4: number; bram: number; lutram: number; muxf: number; error?: string }> };
export const buildFacts = facts as Record<string, any>;

/** Slot (router) index -> mesh coordinates and node id. */
export const SLOT_XY = (s: number): [number, number] => [s % 3, Math.floor(s / 3)];
export const SLOT_ID = [0, 1, 2, 4, 5, 6];
export const ID_SLOT: Record<number, number> = { 0: 0, 1: 1, 2: 2, 4: 3, 5: 4, 6: 5 };
export const NODE_KEY: Record<number, string> = { 0: 'rot', 1: 'cpu_a', 2: 'mem', 4: 'cpu_b', 5: 'spare', 6: 'ext' };
export const KEY_ID: Record<string, number> = { rot: 0, cpu_a: 1, mem: 2, cpu_b: 4, spare: 5, ext: 6 };

export const synthHistory = hist as Record<string, { before_lut: number; cause: string; fix: string } | string>;
