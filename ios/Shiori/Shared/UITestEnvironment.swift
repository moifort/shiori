#if DEBUG
import FirebaseAuth
import Foundation

/// Signs the app in without Sign in with Apple, so the UI tests can reach the
/// screens behind the login wall. Apple's sheet is a system process XCUITest
/// cannot drive, so an end-to-end run points Firebase Auth at the local
/// emulator instead and creates its own account there.
///
/// Debug-only by construction: the whole file is compiled out of the Release
/// configuration the App Store archive is built with.
///
/// Driven by two launch arguments, both required for anything to happen:
///   -uiTestAuthEmulator 127.0.0.1:9099
///   -uiTestAccount      e2e-<uuid>@shiori.test
///
/// The server URL rides the plain `-serverURL` argument, which `APIClient`
/// already reads through `UserDefaults`.
enum UITestEnvironment {
    /// Any password satisfies the emulator; it verifies nothing.
    private static let password = "e2e-password"

    /// Called from `ShioriApp.init()` right after `FirebaseApp.configure()`,
    /// before anything touches `Auth.auth()`.
    static func bootstrapIfNeeded() {
        #if E2E
        if signInTestReaderIfAsked() { return }
        #endif
        guard
            let emulator = value(for: "-uiTestAuthEmulator"),
            let email = value(for: "-uiTestAccount"),
            let (host, port) = split(emulator)
        else { return }

        Auth.auth().useEmulator(withHost: host, port: port)
        // A previous run leaves its session in the simulator's keychain. Signing
        // out first means the app never shows the old account's library while the
        // new sign-in is still in flight.
        try? Auth.auth().signOut()

        Task {
            do {
                // The emulator starts empty on every run, so the account is
                // created here. Falling back to a sign-in covers the app being
                // re-launched inside one test, where the account already exists.
                do {
                    _ = try await Auth.auth().createUser(withEmail: email, password: password)
                } catch {
                    _ = try await Auth.auth().signIn(withEmail: email, password: password)
                }
            } catch {
                // No XCTFail available here: the test fails on its own when the
                // login screen never goes away, and this line says why.
                print("[UITestEnvironment] sign-in failed for \(email): \(error)")
            }
        }
    }

    #if E2E
    /// The iOS end-to-end run against production (`ios/e2e/run.sh`): signs a test
    /// reader in with Firebase email and password, Apple's sheet being out of a
    /// test's reach. Compiled only into the e2e build (`-e2e` Debug build with the
    /// `E2E` condition), never into a build a reader gets; the server lets a password
    /// sign-in in for the `TEST_USER_EMAILS` alone.
    ///
    ///   -e2eAccount shiori.e2e.b@gmail.com
    ///
    /// The passwords are compiled in from `E2ESecrets.swift`, gitignored and written
    /// by the run from `~/Code/.shiori-e2e.env`: never a launch argument, which
    /// Maestro would print in its logs. A reader already signed in as that account is
    /// kept; another is signed out first. Account A is thrown away every night, so it
    /// is created when it does not exist.
    private static func signInTestReaderIfAsked() -> Bool {
        guard let email = value(for: "-e2eAccount") else { return false }
        signInTestReader(email)
        return true
    }

    /// `shiori://e2e-sign-in?account=<email>`: the same account switch, on the running app.
    /// A relaunch would end the process that promised what the share sheet copied (the
    /// invitation link is a promised `public.url`), and the next account would find the
    /// pasteboard empty. Returns whether the link was this one.
    static func signInTestReader(from url: URL) -> Bool {
        guard url.scheme == "shiori", url.host == "e2e-sign-in",
              let email = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                  .queryItems?.first(where: { $0.name == "account" })?.value
        else { return false }
        signInTestReader(email)
        return true
    }

    private static func signInTestReader(_ account: String) {
        let email = account.lowercased()
        if Auth.auth().currentUser?.email?.lowercased() == email { return }
        guard let password = E2ESecrets.passwords[email], !password.isEmpty else {
            print("[E2E] no password for \(email) in E2ESecrets.swift (see ios/e2e/README.md)")
            return
        }
        try? Auth.auth().signOut()
        Task {
            do {
                _ = try await Auth.auth().signIn(withEmail: email, password: password)
            } catch let error as NSError
                where error.domain == AuthErrorDomain
                && [AuthErrorCode.userNotFound.rawValue, AuthErrorCode.invalidCredential.rawValue]
                    .contains(error.code)
                && E2ESecrets.createdOnDemand.contains(email)
            {
                do {
                    _ = try await Auth.auth().createUser(withEmail: email, password: password)
                } catch {
                    print("[E2E] sign-up failed for \(email): \(error)")
                }
            } catch {
                print("[E2E] sign-in failed for \(email): \(error)")
            }
        }
    }
    #endif

    /// Reads the value following `name` in the launch arguments.
    private static func value(for name: String) -> String? {
        let arguments = ProcessInfo.processInfo.arguments
        guard let index = arguments.firstIndex(of: name), index + 1 < arguments.count
        else { return nil }
        return arguments[index + 1]
    }

    private static func split(_ hostPort: String) -> (String, Int)? {
        let parts = hostPort.split(separator: ":")
        guard parts.count == 2, let port = Int(parts[1]) else { return nil }
        return (String(parts[0]), port)
    }
}
#endif
