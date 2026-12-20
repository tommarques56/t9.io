#pragma once

#include "HybridT9HighlightsSpec.hpp"

namespace margelo::nitro::t9highlights {

class HybridT9Highlights : public HybridT9HighlightsSpec {
public:
  HybridT9Highlights() : HybridObject(TAG) {}

  std::optional<std::shared_ptr<ArrayBuffer>> tokenize(SourceText source,
                                                       double language) override;
};

} // namespace margelo::nitro::t9highlights
