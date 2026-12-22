plugins {
    id("com.android.application")
}

// A chave de envio fica fora do repositório. Sem ela (no computador de quem contribui e nos pull
// requests), a versão de release sai sem assinatura e o resto funciona igual.
val keystore = providers.environmentVariable("ANDROID_KEYSTORE").orNull
val keystorePassword = providers.environmentVariable("ANDROID_KEYSTORE_PASSWORD").orNull

android {
    namespace = "com.pairmodoro"
    compileSdk = 36

    defaultConfig {
        // Definitivo: é o endereço do app na loja e está no assetlinks.json do site.
        applicationId = "com.pairmodoro"
        minSdk = 24
        targetSdk = 36
        // Cada envio à loja precisa de um versionCode maior que o anterior.
        versionCode = 1
        versionName = "1.0.0"
    }

    signingConfigs {
        if (keystore != null && keystorePassword != null) {
            create("upload") {
                storeFile = file(keystore)
                storePassword = keystorePassword
                keyAlias = "upload"
                keyPassword = keystorePassword
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.findByName("upload")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    lint {
        warningsAsErrors = true
        // Versão nova de dependência é assunto do Dependabot, não motivo para o CI quebrar.
        disable += setOf("GradleDependency", "NewerVersionAvailable", "AndroidGradlePluginVersion", "OldTargetApi")
    }
}

dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.8.0")

    testImplementation("junit:junit:4.13.2")
    // O org.json do Android é só casca nos testes que rodam no computador.
    testImplementation("org.json:json:20261213")
}
