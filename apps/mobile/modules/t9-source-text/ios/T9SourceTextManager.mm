#import <React/RCTUIManager.h>
#import <React/RCTViewManager.h>

@interface T9SourceTextManager : RCTViewManager
@end

@implementation T9SourceTextManager

RCT_EXPORT_MODULE(T9SourceText)

- (UIView *)view {
  return [[UIView alloc] init];
}

@end

@interface T9SourceTextRunManager : RCTViewManager
@end

@implementation T9SourceTextRunManager

RCT_EXPORT_MODULE(T9SourceTextRun)

- (UIView *)view {
  return nil;
}

@end
