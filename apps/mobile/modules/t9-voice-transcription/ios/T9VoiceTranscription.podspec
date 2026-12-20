Pod::Spec.new do |s|
  s.name = 'T9VoiceTranscription'
  s.version = '1.0.0'
  s.summary = 'Local recording conversion for T9.io dictation.'
  s.author = 'T9 Tools'
  s.homepage = 'https://t9io.com'
  s.platform = :ios, '18.0'
  s.source = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '*.swift'
  s.frameworks = 'AudioToolbox'
end
