
# MedStudy Hub

A responsive medical study-material portal with public browsing, search and filtering, plus an admin dashboard for uploads and subject management.

## Run locally

```bash
npm start
```

Open `http://localhost:3000`.

Set an admin password to enable admin login:

```bash
ADMIN_PASSWORD='replace-with-a-strong-password' npm start
```

Admin login is disabled when `ADMIN_PASSWORD` is not set.

## Storage

Uploaded files and their metadata are stored in `data/uploads` and `data/database.json`. These files are persistent when the server's working directory is backed by persistent storage.
