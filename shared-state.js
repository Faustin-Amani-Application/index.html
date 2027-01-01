(function () {
  const endpoint = "/api/state";
  const equal = (left, right) => JSON.stringify(left) === JSON.stringify(right);

  function merge(base, local, remote, preferRemote = false) {
    if (equal(local, base)) return remote;
    if (equal(remote, base) || equal(local, remote)) return local;

    if (Array.isArray(local) && Array.isArray(remote)) {
      const keyFor = (item) => {
        if (!item || typeof item !== "object") return null;
        return item.id ?? item.formId ?? item.milestoneId ?? null;
      };
      if (local.every((item) => keyFor(item) !== null) && remote.every((item) => keyFor(item) !== null)) {
        const baseItems = new Map((Array.isArray(base) ? base : []).map((item) => [keyFor(item), item]));
        const localItems = new Map(local.map((item) => [keyFor(item), item]));
        const remoteItems = new Map(remote.map((item) => [keyFor(item), item]));
        const order = [...remoteItems.keys(), ...localItems.keys()].filter((id, index, ids) => ids.indexOf(id) === index);
        const result = [];
        for (const id of order) {
          const previous = baseItems.get(id);
          const localItem = localItems.get(id);
          const remoteItem = remoteItems.get(id);
          if (localItem === undefined && remoteItem === undefined) continue;
          if (localItem === undefined) {
            if (previous !== undefined && equal(remoteItem, previous)) continue;
            result.push(remoteItem);
          } else if (remoteItem === undefined) {
            if (previous !== undefined && equal(localItem, previous)) continue;
            result.push(localItem);
          } else {
            result.push(merge(previous, localItem, remoteItem, preferRemote));
          }
        }
        return result;
      }

      if (local.every((item) => typeof item !== "object") && remote.every((item) => typeof item !== "object")) {
        const previousItems = new Set(Array.isArray(base) ? base : []);
        const localItems = new Set(local);
        const remoteItems = new Set(remote);
        return [...new Set([...remote, ...local])].filter((item) => {
          const wasPresent = previousItems.has(item);
          const localPresent = localItems.has(item);
          const remotePresent = remoteItems.has(item);
          return localPresent === wasPresent ? remotePresent : remotePresent === wasPresent ? localPresent : localPresent || remotePresent;
        });
      }
    }

    if (
      local && remote && typeof local === "object" && typeof remote === "object" &&
      !Array.isArray(local) && !Array.isArray(remote)
    ) {
      const previous = base && typeof base === "object" && !Array.isArray(base) ? base : {};
      const result = {};
      for (const key of new Set([...Object.keys(previous), ...Object.keys(local), ...Object.keys(remote)])) {
        const hadPrevious = Object.prototype.hasOwnProperty.call(previous, key);
        const hasLocal = Object.prototype.hasOwnProperty.call(local, key);
        const hasRemote = Object.prototype.hasOwnProperty.call(remote, key);
        if (!hasLocal && !hasRemote) continue;
        if (!hasLocal) {
          if (!hadPrevious || !equal(remote[key], previous[key])) result[key] = remote[key];
          continue;
        }
        if (!hasRemote) {
          if (!hadPrevious || !equal(local[key], previous[key])) result[key] = local[key];
          continue;
        }
        result[key] = merge(hadPrevious ? previous[key] : undefined, local[key], remote[key], preferRemote);
      }
      return result;
    }

    return preferRemote ? remote : local;
  }

  function start(setState, initialState, notify) {
    let active = true;
    let ready = false;
    let refreshing = false;
    let saving = false;
    let warned = false;
    let latest = initialState;
    let baseline;
    let saveTimer;
    let refreshTimer;

    const write = async (state) => {
      const response = await fetch(endpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state })
      });
      if (!response.ok) throw new Error(`Synchronisation indisponible (${response.status})`);
      return response.json();
    };

    const scheduleSave = () => {
      if (!ready || !active) return;
      window.clearTimeout(saveTimer);
      saveTimer = window.setTimeout(async () => {
        if (saving || equal(latest, baseline)) return;
        saving = true;
        const snapshot = latest;
        try {
          const saved = await write(snapshot);
          baseline = saved.state;
          warned = false;
          if (!equal(latest, snapshot)) scheduleSave();
        } catch (error) {
          console.error("Échec de la synchronisation partagée", error);
          if (!warned) {
            notify("Échec de la synchronisation partagée. Les données restent enregistrées dans ce navigateur. / Shared sync failed; data remains saved in this browser.");
            warned = true;
          }
          if (active) saveTimer = window.setTimeout(scheduleSave, 5000);
        } finally {
          saving = false;
        }
      }, 300);
    };

    const refresh = async () => {
      if (!active || refreshing || saving) return;
      refreshing = true;
      try {
        const response = await fetch(endpoint, { cache: "no-store" });
        if (!response.ok) throw new Error(`Synchronisation indisponible (${response.status})`);
        const data = await response.json();
        warned = false;

        if (!ready) {
          let remote = data.state;
          if (!remote) {
            const legacy = new Map((data.legacyTasks || []).map((task) => [task.id, task]));
            remote = {
              ...latest,
              actions: latest.actions.map((action) => {
                const task = legacy.get(action.id);
                return task ? {
                  ...action,
                  statut: task.status,
                  tauxAvancement: task.progress,
                  archived: task.archived,
                  dateMiseAJour: task.updatedAt || action.dateMiseAJour
                } : action;
              })
            };
            const saved = await write(remote);
            remote = saved.state;
          } else {
            remote = merge(null, latest, remote, true);
            if (!equal(remote, data.state)) await write(remote);
          }
          baseline = data.state || remote;
          latest = remote;
          ready = true;
          setState(() => remote);
          return;
        }

        if (equal(data.state, baseline)) return;
        const merged = merge(baseline, latest, data.state);
        baseline = data.state;
        if (!equal(merged, latest)) {
          latest = merged;
          setState(() => merged);
        }
        if (!equal(merged, data.state)) scheduleSave();
      } catch (error) {
        console.error("Échec de la lecture des données partagées", error);
        if (!warned) {
          notify("Données partagées indisponibles; vérifiez la configuration Azure. / Shared data unavailable; check Azure configuration.");
          warned = true;
        }
      } finally {
        refreshing = false;
      }
    };

    window.__RESET_SHARED_SAVE__ = (state) => {
      latest = state;
      scheduleSave();
    };
    refresh();
    refreshTimer = window.setInterval(refresh, 5000);
    return () => {
      active = false;
      window.clearTimeout(saveTimer);
      window.clearInterval(refreshTimer);
      delete window.__RESET_SHARED_SAVE__;
    };
  }

  window.__RESET_SHARED_SYNC__ = start;
})();
