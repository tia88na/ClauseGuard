import { ClauseGuardApp, type InitialAppData } from "@/components/ClauseGuardApp";
import { analyzeDocument } from "@/lib/server/analyzer";
import { getRuntimeEnv } from "@/lib/server/env";
import { checkFastApiHealth } from "@/lib/server/fastapi-bridge";
import {
  getAutomatedUnittestCount,
  getCuadManifest,
  getCuadSummaries,
  getDemoDocuments,
  getDemoDraftLabels,
  getDemoManifest,
  getHumanReviewTemplate,
  getMeasuredBenchmarks,
  getReferenceDocuments,
  getVerificationSnapshot,
} from "@/lib/server/repo-data";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const demoDocuments = getDemoDocuments();
  const referenceDocuments = await getReferenceDocuments();
  const firstDoc = referenceDocuments[0] ?? demoDocuments[0];

  const env = getRuntimeEnv();
  const fastApi = await checkFastApiHealth(env.fastApiUrl, 400);

  const initialAnalysis = await analyzeDocument(firstDoc, {
    perspective: firstDoc.perspective || "Customer",
    forceDemo: true,
  });

  const verificationRaw = getVerificationSnapshot();
  const automatedTestsCount = getAutomatedUnittestCount();
  const benchmarks = getMeasuredBenchmarks();
  const initial: InitialAppData = {
    referenceDocuments,
    initialAnalysis,
    benchmarks,
    automatedTestsCount,
    runtime: {
      defaultModel: env.modelName,
      fastApiUrl: env.fastApiUrl,
      fastApiReachable: fastApi.reachable,
      hasGoogleKey: Boolean(env.googleApiKey),
      hasOpenAiKey: Boolean(env.openaiApiKey),
    },
    dataset: {
      demo_manifest: getDemoManifest(),
      demo_documents: demoDocuments,
      draft_labels: getDemoDraftLabels(),
      review_template: getHumanReviewTemplate(),
      cuad_manifest: getCuadManifest(),
      cuad_summaries: getCuadSummaries(),
      verification: verificationRaw
        ? {
            tests_run: automatedTestsCount,
            failures: Number(verificationRaw.failures ?? 0),
            errors: Number(verificationRaw.errors ?? 0),
            passed: Boolean(verificationRaw.passed ?? true),
            run_at_utc: String(verificationRaw.run_at_utc ?? ""),
            model_evaluation_performed: Boolean(benchmarks),
          }
        : null,
    },
  };

  return <ClauseGuardApp initial={initial} />;
}
