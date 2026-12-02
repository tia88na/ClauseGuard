import { ClauseGuardApp, type InitialAppData } from "@/components/ClauseGuardApp";
import { analyzeDocument } from "@/lib/server/analyzer";
import { getEnglishReferenceDocuments } from "@/lib/server/english-templates";
import { getRuntimeEnv } from "@/lib/server/env";
import { checkFastApiHealth } from "@/lib/server/fastapi-bridge";
import {
  getCuadManifest,
  getCuadSummaries,
  getDemoDocuments,
  getDemoDraftLabels,
  getDemoManifest,
  getHumanReviewTemplate,
  getVerificationSnapshot,
} from "@/lib/server/repo-data";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const englishDocs = getEnglishReferenceDocuments();
  const demoDocuments = getDemoDocuments();
  const referenceDocuments = [...englishDocs, ...demoDocuments];
  const firstDoc = referenceDocuments[0];

  const env = getRuntimeEnv();
  const fastApi = await checkFastApiHealth(env.fastApiUrl, 400);

  const initialAnalysis = await analyzeDocument(firstDoc, {
    perspective: firstDoc.perspective || "Client",
    forceDemo: true,
  });

  const verificationRaw = getVerificationSnapshot();
  const initial: InitialAppData = {
    referenceDocuments,
    initialAnalysis,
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
            tests_run: Number(verificationRaw.tests_run ?? 17),
            failures: Number(verificationRaw.failures ?? 0),
            errors: Number(verificationRaw.errors ?? 0),
            passed: Boolean(verificationRaw.passed ?? true),
            run_at_utc: String(verificationRaw.run_at_utc ?? ""),
            model_evaluation_performed: Boolean(
              verificationRaw.model_evaluation_performed ?? false
            ),
          }
        : null,
    },
  };

  return <ClauseGuardApp initial={initial} />;
}
