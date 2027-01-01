# Synchronisation partagée

L'API sauvegarde les statuts, les pourcentages d'avancement et l'archivage des tâches dans Azure Table Storage. Les navigateurs chargent ces valeurs à l'ouverture, enregistrent leurs changements auprès de l'API et vérifient les mises à jour des autres utilisateurs toutes les cinq secondes. Lors de la première connexion à une table vide, les valeurs du navigateur sont importées pour initialiser le partage.

## Configuration Azure

1. Créer un compte Azure Storage et récupérer sa chaîne de connexion.
2. Dans les paramètres de l'Azure Static Web App, ajouter le paramètre d'application `TABLES_CONNECTION_STRING` avec cette chaîne comme valeur. Ne pas la placer dans le dépôt ni dans le code du navigateur.
3. Déployer la branche `main`. Le workflow GitHub Actions de ce dépôt déploie l'application et son API; l'API crée la table `closeoutmonitoringdata` au premier appel.
4. Ouvrir l'application dans deux navigateurs et vérifier qu'un changement de statut ou de progression apparaît dans l'autre sous quelques secondes.

Les routes API sont configurées pour un accès anonyme, conformément au choix de partage par lien. Toute personne qui connaît l'URL peut donc lire et modifier les statuts. Pour des données confidentielles ou des modifications réservées à une équipe, réactiver l'authentification Azure Static Web Apps et une liste d'éditeurs avant le déploiement.
