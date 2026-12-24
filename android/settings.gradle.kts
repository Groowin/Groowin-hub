// Google-дың Maven Central айнасы: Central GitHub серверлеріне 429 берген кезде де жинау тоқтамайды
pluginManagement { repositories { google(); maven("https://maven-central.storage-download.googleapis.com/maven2/"); mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement { repositories { google(); maven("https://maven-central.storage-download.googleapis.com/maven2/"); mavenCentral() } }
rootProject.name = "Groowin"
include(":app")
