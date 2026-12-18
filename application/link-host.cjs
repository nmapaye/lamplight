// Keep the public invite host and the native associated domain in agreement.
function resolveLinkHost(host, projectId) {
  const explicit = (host ?? '').trim().toLowerCase();
  const project = (projectId ?? '').trim();
  const candidate = explicit || (/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project) && !project.startsWith('demo-')
    ? `${project}.web.app`
    : '');
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(candidate) ? candidate : null;
}

exports.resolveLinkHost = resolveLinkHost;
