function gardenKey(config, mode, actor) {
  return ['moodsky', 'garden', config.cloudEnvId || 'local', mode, actor || 'guest'].join(':');
}

function activeGardenKey(config, workspace, session) {
  const actor = workspace ? workspace.currentActor() : session.capture()?.scope;
  return gardenKey(config, workspace ? 'workspace' : 'classic', actor);
}
module.exports = { gardenKey, activeGardenKey };
