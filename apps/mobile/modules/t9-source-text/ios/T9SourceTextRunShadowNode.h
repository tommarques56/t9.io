#pragma once

#include <react/renderer/components/T9SourceTextSpec/EventEmitters.h>
#include <react/renderer/components/T9SourceTextSpec/Props.h>
#include <react/renderer/components/T9SourceTextSpec/States.h>
#include <react/renderer/components/view/ConcreteViewShadowNode.h>

namespace facebook::react {
extern const char T9SourceTextRunComponentName[];

using T9SourceTextRunShadowNode =
    ConcreteViewShadowNode<T9SourceTextRunComponentName, T9SourceTextRunProps,
                           T9SourceTextRunEventEmitter, T9SourceTextRunState>;
} // namespace facebook::react
