import { HeuristicAnalyzer } from '../adapters/heuristic-analyzer.js';
import { BasicDraftGenerator } from '../adapters/basic-draft-generator.js';
import { HeuristicPricer } from '../adapters/heuristic-pricer.js';
import { CreateListingDraftUseCase } from '../use-cases/create-listing-draft-use-case.js';

export function buildLocalDraftPipeline() {
  return new CreateListingDraftUseCase({
    analyzer: new HeuristicAnalyzer(),
    pricer: new HeuristicPricer(),
    draftGenerator: new BasicDraftGenerator(),
  });
}
