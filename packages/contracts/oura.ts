/** Provisional V2 projection. Provider day and field names stay intact. No merged health scores. */
export const ouraIntegration = {
  provider: 'oura', status: 'scaffold', liveEnabled: false,
  authorizationUrl: 'https://cloud.ouraring.com/oauth/authorize',
  tokenUrl: 'https://api.ouraring.com/oauth/token',
  scopes: ['daily'], datasets: ['daily_activity', 'sleep'],
} as const
export type OuraDataset = typeof ouraIntegration.datasets[number]
export type OuraActivity = { id: string; day: string; steps: number | null; active_calories: number | null; total_calories: number | null }
export type OuraSleep = { id: string; day: string; bedtime_start: string; bedtime_end: string; type: string; total_sleep_duration: number | null; lowest_heart_rate: number | null }
export type OuraRecords = { daily_activity: OuraActivity; sleep: OuraSleep }
export type OuraPage<D extends OuraDataset> = {
  provider: 'oura'; dataset: D; mappingVersion: 'oura-v2-provisional-v1';
  records: OuraRecords[D][]; nextToken: string | null;
  // Reaching the final page is not evidence of full upstream coverage/reconciliation.
  scanComplete: boolean; coverage: 'unverified';
}
