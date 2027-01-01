# Synchronisation partagée

L'API sauvegarde l'état complet de l'application (actions, formulaires, suivis et listes personnalisées) dans Azure Table Storage. Les navigateurs chargent et fusionnent les enregistrements à l'ouverture, enregistrent leurs changements et vérifient ceux des autres utilisateurs toutes les cinq secondes. Les mises à jour simultanées d'enregistrements distincts sont fusionnées; les anciennes données de statuts sont importées lors de la première initialisation.

## Configuration Azure

1. Créer un compte Azure Storage et récupérer sa chaîne de connexion.
2. Dans les paramètres de l'Azure Static Web App, ajouter le paramètre d'application `TABLES_CONNECTION_STRING` avec cette chaîne comme valeur. Ne pas la placer dans le dépôt ni dans le code du navigateur. Sans ce paramètre, la lecture et l'écriture partagées échouent.
3. Déployer la branche `main`. Le workflow GitHub Actions de ce dépôt déploie l'application et son API; l'API crée la table `closeoutmonitoringdata` au premier appel et tolère les redémarrages lorsque la table existe déjà.
4. Ouvrir l'application dans deux navigateurs et vérifier qu'un ajout ou une modification d'enregistrement apparaît dans l'autre sous quelques secondes.

Les routes API sont configurées pour un accès anonyme, conformément au choix de partage par lien. Toute personne qui connaît l'URL peut donc lire et modifier les statuts. Pour des données confidentielles ou des modifications réservées à une équipe, réactiver l'authentification Azure Static Web Apps et une liste d'éditeurs avant le déploiement.
