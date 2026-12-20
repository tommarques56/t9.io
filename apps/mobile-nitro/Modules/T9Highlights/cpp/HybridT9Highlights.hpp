#pragma once

#include <T9Highlights/HybridT9HighlightsSpec.hpp>

namespace margelo::nitro::app::t9highlights {

class HybridT9Highlights : public HybridT9HighlightsSpec {
public:
  HybridT9Highlights() = default;

  std::optional<ArrayBuffer> tokenize(const std::string& source, double language) override;
};

} // namespace margelo::nitro::app::t9highlights
