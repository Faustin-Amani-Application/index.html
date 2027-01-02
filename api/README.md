# Synchronisation partagée

L'API sauvegarde l'état complet de l'application (actions, formulaires, suivis et listes personnalisées) dans Azure Table Storage. Le navigateur utilise automatiquement `/api/closeout-state` : les changements sont publiés après chaque modification, et les autres utilisateurs récupèrent les mises à jour toutes les 15 secondes ou avec le bouton « Actualiser depuis le serveur ». L'ancien point `/api/state` reste disponible pour compatibilité.

## Configuration Azure

1. Créer un compte Azure Storage et récupérer sa chaîne de connexion.
2. Dans les paramètres de l'Azure Static Web App, ajouter le paramètre d'application `TABLES_CONNECTION_STRING` avec cette chaîne comme valeur. Ne pas la placer dans le dépôt ni dans le code du navigateur. Sans ce paramètre, la lecture et l'écriture partagées échouent.
3. Déployer la branche `main`. Le workflow GitHub Actions de ce dépôt déploie l'application et son API; l'API crée la table `closeoutmonitoringdata` au premier appel et tolère les redémarrages lorsque la table existe déjà.
4. Ouvrir l'application dans deux navigateurs et vérifier qu'un ajout, une modification ou une suppression apparaît dans l'autre au prochain rafraîchissement automatique ou manuel.

Pour le développement local, lancer le front-end et l'API Azure Functions ensemble afin que `/api/closeout-state` soit routé vers les Functions. Si l'application est ouverte directement comme fichier (`file://`), un point d'API local n'est pas disponible.

Les routes API sont configurées pour un accès anonyme, conformément au choix de partage par lien. Toute personne qui connaît l'URL peut donc lire et modifier les statuts. Pour des données confidentielles ou des modifications réservées à une équipe, réactiver l'authentification Azure Static Web Apps et une liste d'éditeurs avant le déploiement.
