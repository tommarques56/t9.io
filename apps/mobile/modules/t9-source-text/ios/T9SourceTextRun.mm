#import "T9SourceTextRun.h"
#import <React/RCTFabricComponentsPlugins.h>
#import "T9SourceTextRunComponentDescriptor.h"
#import <react/renderer/components/T9SourceTextSpec/Props.h>
#import <react/renderer/components/T9SourceTextSpec/RCTComponentViewHelpers.h>

using namespace facebook::react;

@interface T9SourceTextRun () <RCTT9SourceTextRunViewProtocol>

@end

@implementation T9SourceTextRun {
  NSString *_text;
}

+ (ComponentDescriptorProvider)componentDescriptorProvider {
  return concreteComponentDescriptorProvider<
      T9SourceTextRunComponentDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame {
  if (self = [super initWithFrame:frame]) {
    static const auto defaultProps =
        std::make_shared<const T9SourceTextRunProps>();
    _props = defaultProps;
  }
  return self;
}

- (void)updateProps:(Props::Shared const &)props
           oldProps:(Props::Shared const &)oldProps {
  const auto &oldViewProps =
      *std::static_pointer_cast<T9SourceTextRunProps const>(_props);
  const auto &newViewProps =
      *std::static_pointer_cast<T9SourceTextRunProps const>(props);

  if (newViewProps.text != oldViewProps.text) {
    NSString *text = [NSString stringWithUTF8String:newViewProps.text.c_str()];
    _text = text;
  }

  [super updateProps:props oldProps:oldProps];
}

+ (BOOL)shouldBeRecycled {
  return NO;
}

Class<RCTComponentViewProtocol> T9SourceTextRunCls(void) {
  return T9SourceTextRun.class;
}

@end
