plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}
android {
    namespace = "kz.groowin.hub"
    compileSdk = 34
    defaultConfig {
        applicationId = "kz.groowin.hub"
        minSdk = 26
        targetSdk = 34
        versionCode = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()
        versionName = "0.1"
    }
    // Тұрақты қолтаңба: жаңа нұсқа ескісінің үстіне орнатылсын
    val ksPath = System.getenv("GROOWIN_KS_PATH")
    if (ksPath != null && File(ksPath).exists()) {
        signingConfigs {
            create("groowin") {
                storeFile = File(ksPath)
                storePassword = System.getenv("GROOWIN_KS_PASS")
                keyAlias = System.getenv("GROOWIN_KEY_ALIAS") ?: "groowin"
                keyPassword = System.getenv("GROOWIN_KS_PASS")
            }
        }
        buildTypes {
            getByName("debug") { signingConfig = signingConfigs.getByName("groowin") }
            getByName("release") { signingConfig = signingConfigs.getByName("groowin") }
        }
    }
    buildTypes { release { isMinifyEnabled = false } }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
    // Виджетті Android-тың өз рендерімен суретке түсіретін тест (Robolectric)
    testOptions {
        unitTests {
            isIncludeAndroidResources = true
            all { it.systemProperty("robolectric.dependency.repo.url", "https://maven-central.storage-download.googleapis.com/maven2"); it.systemProperty("robolectric.dependency.repo.id", "central-mirror") }
        }
    }
}
dependencies {
    implementation("androidx.core:core:1.13.1")
    // Google арқылы ояту. Kotlin 1.9 пен compileSdk 34-ке сай нұсқа
    implementation("com.google.firebase:firebase-messaging:24.0.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.13")
}
