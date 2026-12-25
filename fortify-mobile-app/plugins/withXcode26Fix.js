const { withDangerousMod, withXcodeProject } = require("@expo/config-plugins");
const fs = require("fs");
const path = require("path");

const EXPLICIT_MODULES_MARKER =
  "# Xcode 26 can fail dependency scanning for React Native prebuilt modules when Swift explicit modules are enabled.";

const EXPLICIT_MODULES_SNIPPET = `
    # Xcode 26 can fail dependency scanning for React Native prebuilt modules when Swift explicit modules are enabled.
    # Disable explicit modules for Pods so Swift module scans can resolve React C++ stdlib headers.
    projects = [installer.pods_project]
    projects += installer.generated_projects if installer.respond_to?(:generated_projects)
    projects.compact.each do |project|
      project.build_configurations.each do |config|
        config.build_settings['SWIFT_ENABLE_EXPLICIT_MODULES'] = 'NO'
      end

      project.targets.each do |target|
        target.build_configurations.each do |config|
          config.build_settings['SWIFT_ENABLE_EXPLICIT_MODULES'] = 'NO'
        end
      end

      project.save
    end
`;

function patchPodfile(contents) {
  if (contents.includes(EXPLICIT_MODULES_MARKER)) {
    return contents;
  }

  const anchor = "    )\n  end";
  if (!contents.includes(anchor)) {
    throw new Error("Unable to find the React Native post_install block in ios/Podfile.");
  }

  return contents.replace(anchor, `    )\n${EXPLICIT_MODULES_SNIPPET}\n  end`);
}

function disableExplicitModules(project) {
  const configurations = project.pbxXCBuildConfigurationSection();

  for (const config of Object.values(configurations)) {
    if (!config || typeof config !== "object" || !config.buildSettings) {
      continue;
    }

    config.buildSettings.SWIFT_ENABLE_EXPLICIT_MODULES = "NO";
  }
}

module.exports = function withXcode26Fix(config) {
  config = withXcodeProject(config, (modConfig) => {
    disableExplicitModules(modConfig.modResults);
    return modConfig;
  });

  return withDangerousMod(config, [
    "ios",
    async (modConfig) => {
      const podfilePath = path.join(modConfig.modRequest.platformProjectRoot, "Podfile");
      const contents = fs.readFileSync(podfilePath, "utf8");
      const nextContents = patchPodfile(contents);

      if (contents !== nextContents) {
        fs.writeFileSync(podfilePath, nextContents);
      }

      return modConfig;
    },
  ]);
};
