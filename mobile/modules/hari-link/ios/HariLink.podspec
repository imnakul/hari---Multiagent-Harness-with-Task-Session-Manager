Pod::Spec.new do |s|
  s.name = 'HariLink'
  s.version = '0.1.0'
  s.summary = 'Hari direct QUIC connection'
  s.description = s.summary
  s.license = { :type => 'MIT' }
  s.author = 'Hari'
  s.homepage = 'https://github.com/imnakul/hari'
  s.platforms = { :ios => '16.4' }
  s.source = { :git => 'https://github.com/imnakul/hari.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
  s.resource_bundles = { 'HariTranscriptAssets' => ['Resources/transcript-artwork.json'] }
  s.vendored_frameworks = 'HariLinkCore.xcframework'
  s.frameworks = 'Security', 'SystemConfiguration', 'UIKit', 'CoreText'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
