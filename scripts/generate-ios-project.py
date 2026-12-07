#!/usr/bin/env python3
"""Deterministic Xcode project; no XcodeGen/Homebrew/download prerequisite."""
from pathlib import Path
import hashlib
root=Path(__file__).resolve().parents[1]/'apps/ios-companion'
def ident(name): return hashlib.sha256(name.encode()).hexdigest()[:24].upper()
def ref(name): return ident(name)
objects=[]
def add(name,body): objects.append(f'{ref(name)} = {{ {body} }};')
files=sorted((root/'Sources/Companion').glob('*.swift'))
for f in files:
 add('file:'+f.name,f'isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = "Sources/Companion/{f.name}"; sourceTree = "<group>";')
 add('build:'+f.name,f'isa = PBXBuildFile; fileRef = {ref("file:"+f.name)};')
add('config','isa = PBXFileReference; lastKnownFileType = text.xcconfig; path = Base.xcconfig; sourceTree = "<group>";')
add('product','isa = PBXFileReference; explicitFileType = wrapper.application; path = Companion.app; sourceTree = BUILT_PRODUCTS_DIR;')
add('group','isa = PBXGroup; children = ('+','.join(ref('file:'+f.name) for f in files)+','+ref('config')+','+ref('products')+'); sourceTree = "<group>";')
add('products',f'isa = PBXGroup; children = ({ref("product")}); name = Products; sourceTree = "<group>";')
add('sources','isa = PBXSourcesBuildPhase; buildActionMask = 2147483647; files = ('+','.join(ref('build:'+f.name) for f in files)+'); runOnlyForDeploymentPostprocessing = 0;')
add('frameworks',f'isa = PBXFrameworksBuildPhase; buildActionMask = 2147483647; files = ({ref("supabase-build")},{ref("core-build")}); runOnlyForDeploymentPostprocessing = 0;')
add('resources','isa = PBXResourcesBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0;')
add('supabase','isa = XCRemoteSwiftPackageReference; repositoryURL = "https://github.com/supabase/supabase-swift.git"; requirement = { kind = exactVersion; version = 2.40.0; };')
add('core','isa = XCLocalSwiftPackageReference; relativePath = ".";')
for name,product in [('supabase','Supabase'),('core','HealthSyncCore')]:
 add(name+'-product',f'isa = XCSwiftPackageProductDependency; package = {ref(name)}; productName = {product};')
 add(name+'-build',f'isa = PBXBuildFile; productRef = {ref(name+"-product")};')
add('target',f'isa = PBXNativeTarget; buildConfigurationList = {ref("target-configs")}; buildPhases = ({ref("sources")},{ref("frameworks")},{ref("resources")}); buildRules = (); dependencies = (); name = Companion; packageProductDependencies = ({ref("supabase-product")},{ref("core-product")}); productName = Companion; productReference = {ref("product")}; productType = "com.apple.product-type.application";')
for scope in ['project','target']:
 for mode in ['Debug','Release']:
  settings='CLANG_ENABLE_MODULES = YES; SDKROOT = iphoneos;'
  if scope=='target': settings+=' CODE_SIGN_ENTITLEMENTS = Companion.entitlements; GENERATE_INFOPLIST_FILE = NO; INFOPLIST_FILE = Info.plist; PRODUCT_NAME = "$(TARGET_NAME)"; TARGETED_DEVICE_FAMILY = 1; SUPPORTED_PLATFORMS = "iphoneos iphonesimulator";'
  if mode=='Debug': settings+=' SWIFT_OPTIMIZATION_LEVEL = "-Onone";'
  add(scope+mode,f'isa = XCBuildConfiguration; baseConfigurationReference = {ref("config")}; buildSettings = {{ {settings} }}; name = {mode};')
 add(scope+'-configs',f'isa = XCConfigurationList; buildConfigurations = ({ref(scope+"Debug")},{ref(scope+"Release")}); defaultConfigurationIsVisible = 0; defaultConfigurationName = Release;')
add('project',f'isa = PBXProject; attributes = {{ LastUpgradeCheck = 1640; TargetAttributes = {{ {ref("target")} = {{ SystemCapabilities = {{ com.apple.HealthKit = {{ enabled = 1; }}; }}; }}; }}; }}; buildConfigurationList = {ref("project-configs")}; compatibilityVersion = "Xcode 14.0"; developmentRegion = en; hasScannedForEncodings = 0; knownRegions = (en,Base); mainGroup = {ref("group")}; packageReferences = ({ref("supabase")},{ref("core")}); productRefGroup = {ref("products")}; projectDirPath = ""; projectRoot = ""; targets = ({ref("target")});')
project=root/'Companion.xcodeproj';project.mkdir(exist_ok=True)
(project/'project.pbxproj').write_text('// !$*UTF8*$!\n{ archiveVersion = 1; classes = {}; objectVersion = 56; objects = {\n'+'\n'.join(objects)+f'\n}}; rootObject = {ref("project")}; }}\n')
scheme=project/'xcshareddata/xcschemes';scheme.mkdir(parents=True,exist_ok=True)
(scheme/'Companion.xcscheme').write_text(f'''<?xml version="1.0" encoding="UTF-8"?>
<Scheme LastUpgradeVersion="1640" version="1.3"><BuildAction parallelizeBuildables="YES" buildImplicitDependencies="YES"><BuildActionEntries><BuildActionEntry buildForTesting="YES" buildForRunning="YES" buildForProfiling="YES" buildForArchiving="YES" buildForAnalyzing="YES"><BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="{ref('target')}" BuildableName="Companion.app" BlueprintName="Companion" ReferencedContainer="container:Companion.xcodeproj"/></BuildActionEntry></BuildActionEntries></BuildAction><LaunchAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.IDEFoundation.Launcher.LLDB" launchStyle="0" useCustomWorkingDirectory="NO" ignoresPersistentStateOnLaunch="NO" debugDocumentVersioning="YES" debugServiceExtension="internal" allowLocationSimulation="YES"><BuildableProductRunnable runnableDebuggingMode="0"><BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="{ref('target')}" BuildableName="Companion.app" BlueprintName="Companion" ReferencedContainer="container:Companion.xcodeproj"/></BuildableProductRunnable></LaunchAction><ArchiveAction buildConfiguration="Release" revealArchiveInOrganizer="YES"/></Scheme>
''')
print('Generated apps/ios-companion/Companion.xcodeproj')
