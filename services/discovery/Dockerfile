FROM python:3.13.18-slim-bookworm@sha256:f0fa218d5b06f9b9235024fa061cde2cb141f726de52134471053d2d9b5324a3

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
# The base digest fixes the starting point; the upgrade adds Debian security fixes released after it.
# Debian drops superseded versions from its mirrors, so pinning these helpers exactly would break the
# build at the next security fix. The SQL Server driver itself is pinned.
# hadolint ignore=DL3008
RUN apt-get update && apt-get upgrade -y && apt-get install -y --no-install-recommends curl ca-certificates \
    && curl -fsSLo /tmp/microsoft.deb https://packages.microsoft.com/config/debian/12/packages-microsoft-prod.deb \
    && dpkg -i /tmp/microsoft.deb && rm /tmp/microsoft.deb \
    && apt-get update && ACCEPT_EULA=Y apt-get install -y --no-install-recommends msodbcsql18=18.6.1.1-1 unixodbc \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 app && useradd --uid 10001 --gid app --create-home app

WORKDIR /app
COPY requirements.txt /app/requirements.txt
RUN python -m pip install --no-cache-dir --upgrade pip==26.3 \
    && python -m pip install --no-cache-dir -r requirements.txt
COPY --chown=app:app accounts /app/accounts
COPY --chown=app:app discovery /app/discovery
COPY --chown=app:app notifications /app/notifications
COPY --chown=app:app config /app/config
COPY --chown=app:app manage.py serve.py /app/
RUN mkdir /app/data && chown app:app /app/data
USER 10001:10001
EXPOSE 8000
CMD ["python", "serve.py"]
