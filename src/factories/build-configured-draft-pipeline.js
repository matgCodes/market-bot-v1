import { BasicDraftGenerator } from '../adapters/basic-draft-generator.js';
import { HeuristicAnalyzer } from '../adapters/heuristic-analyzer.js';
import { HeuristicPricer } from '../adapters/heuristic-pricer.js';
import { OpenAIVisionAnalyzer } from '../adapters/openai-vision-analyzer.js';
import { CreateListingDraftUseCase } from '../use-cases/create-listing-draft-use-case.js';

export function buildConfiguredDraftPipeline({
  analyzerMode = process.env.LISTING_ANALYZER_MODE ?? 'auto',
  openAIApiKey = process.env.OPENAI_API_KEY,
  openAIModel = process.env.OPENAI_VISION_MODEL ?? 'gpt-4o',
  openAIClient,
  openAIClientFactory,
  openAICwd = process.cwd(),
} = {}) {
  return new CreateListingDraftUseCase({
    analyzer: buildAnalyzer({
      analyzerMode,
      openAIApiKey,
      openAIModel,
      openAIClient,
      openAIClientFactory,
      openAICwd,
    }),
    pricer: new HeuristicPricer(),
    draftGenerator: new BasicDraftGenerator(),
  });
}

function buildAnalyzer({
  analyzerMode,
  openAIApiKey,
  openAIModel,
  openAIClient,
  openAIClientFactory,
  openAICwd,
}) {
  const heuristicAnalyzer = new HeuristicAnalyzer();

  if (analyzerMode === 'heuristic') {
    return heuristicAnalyzer;
  }

  const openAIAnalyzer = new OpenAIVisionAnalyzer({
    apiKey: openAIApiKey,
    model: openAIModel,
    client: openAIClient,
    createClient: openAIClientFactory,
    cwd: openAICwd,
  });

  if (analyzerMode === 'openai') {
    return openAIAnalyzer;
  }

  return new AutoAnalyzer({
    preferredAnalyzer: openAIAnalyzer,
    fallbackAnalyzer: heuristicAnalyzer,
  });
}

class AutoAnalyzer {
  constructor({ preferredAnalyzer, fallbackAnalyzer }) {
    this.preferredAnalyzer = preferredAnalyzer;
    this.fallbackAnalyzer = fallbackAnalyzer;
  }

  async analyze(itemInput) {
    if (this.preferredAnalyzer?.isConfigured?.() && this.preferredAnalyzer.canAnalyze(itemInput)) {
      try {
        return await this.preferredAnalyzer.analyze(itemInput);
      } catch (error) {
        const fallbackAnalysis = await this.fallbackAnalyzer.analyze(itemInput);
        fallbackAnalysis.warnings = [
          ...(fallbackAnalysis.warnings ?? []),
          `OpenAI vision analysis failed; heuristic fallback used: ${error.message}`,
        ];
        return fallbackAnalysis;
      }
    }

    return this.fallbackAnalyzer.analyze(itemInput);
  }
}
