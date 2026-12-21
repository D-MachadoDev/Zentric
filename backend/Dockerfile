# Contexto de build: la raiz del repositorio (compose usa context: . y dockerfile: backend/Dockerfile)
# Los .csproj viven bajo backend/, por eso se copian con ese prefijo.

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Copiar primero solo los manifiestos para aprovechar la cache de restore
COPY ["backend/Zentric.Domain/Zentric.Domain.csproj", "backend/Zentric.Domain/"]
COPY ["backend/Zentric.Application/Zentric.Application.csproj", "backend/Zentric.Application/"]
COPY ["backend/Zentric.Infrastructure/Zentric.Infrastructure.csproj", "backend/Zentric.Infrastructure/"]
COPY ["backend/Zentric.Api/Zentric.Api.csproj", "backend/Zentric.Api/"]
COPY ["backend/Zentric.Tests/Zentric.Tests.csproj", "backend/Zentric.Tests/"]
COPY ["backend/Zentric.slnx", "backend/"]
COPY ["backend/Directory.Build.props", "backend/"]
COPY ["backend/Zentric.Domain/packages.lock.json", "backend/Zentric.Domain/"]
COPY ["backend/Zentric.Application/packages.lock.json", "backend/Zentric.Application/"]
COPY ["backend/Zentric.Infrastructure/packages.lock.json", "backend/Zentric.Infrastructure/"]
COPY ["backend/Zentric.Api/packages.lock.json", "backend/Zentric.Api/"]
COPY ["backend/Zentric.Tests/packages.lock.json", "backend/Zentric.Tests/"]

RUN dotnet restore "backend/Zentric.slnx" --locked-mode

# Codigo fuente
COPY backend/ backend/
WORKDIR "/src/backend/Zentric.Api"
RUN dotnet publish "Zentric.Api.csproj" -c Release -o /app/publish /p:UseAppHost=false --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
# curl solo para el healthcheck de compose: sondea /health sin ejecutar el
# host de .NET una segunda vez (la orden anterior, `dotnet ... --health`,
# arrancaba otra copia de la API en el mismo puerto y fallaba con
# "address already in use", dejando el contenedor como `unhealthy` para siempre).
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl libfontconfig1 fontconfig libgdiplus fonts-liberation \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
EXPOSE 8080
COPY --from=build /app/publish .
# Usuario no root (imagen oficial de .NET 10 en Linux)
USER app
ENTRYPOINT ["dotnet", "Zentric.Api.dll"]
