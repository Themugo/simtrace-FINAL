Pod::Spec.new do |s|
  s.name           = 'SimtraceRecoveryBeacon'
  s.version        = '1.0.0'
  s.summary        = 'SIMTRACE recovery network BLE beacon (CoreBluetooth)'
  s.author         = 'SIMTRACE'
  s.homepage       = 'https://simtrace.site'
  s.license        = { :type => 'Proprietary' }
  s.platforms      = { :ios => '14.0' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'CoreBluetooth'
  s.source_files   = '**/*.{h,m,swift}'
end
