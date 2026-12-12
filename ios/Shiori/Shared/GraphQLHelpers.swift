import Apollo
import ApolloAPI
import Foundation

enum GraphQLHelpers {
    // Cache fully disabled: `.networkOnly` never reads the normalized store, and
    // nothing in the app watches or reads it — avoids a class of stale/normalization bugs.
    //
    // `requestTimeout` overrides the session's 60 s idle limit for a query that
    // may legitimately keep the server silent for longer: a saga catalogued on
    // its first opening.
    //
    // The same query with the same variables, asked while one is on its way,
    // shares that request (`SharedRequests`): the tabs that open together ask
    // for the same rows, and the server answered each apart.
    static func fetch<Q: GraphQLQuery>(
        _ client: ApolloClient,
        query: Q,
        requestTimeout: TimeInterval? = nil
    ) async throws -> Q.Data
    where Q.ResponseFormat == SingleResponseFormat {
        let response = try await SharedRequests.shared.run(AnyHashable(query)) {
            try await calledOffWhenCancelled {
                try await client.fetch(
                    query: query,
                    cachePolicy: .networkOnly,
                    requestConfiguration: requestTimeout.map { RequestConfiguration(requestTimeout: $0) }
                )
            }
        }
        return try unwrap(response)
    }

    /// `requestTimeout` overrides the session's 60 s idle limit for the
    /// mutations that legitimately keep the server silent for longer: a scan,
    /// an import.
    ///
    /// `changesLibrary` is false for a mutation that leaves the books, the sagas
    /// and the figures drawn from them as they were — a scan that only proposes,
    /// a sign-in, an invitation, a purchase check. Every open tab refetches on
    /// the notice, so posting it for those cost three requests for nothing. On
    /// by default: a new mutation that forgets to say stays correct, just dearer.
    ///
    /// `concerning` names the one book or saga a mutation changed, sent as the
    /// notice's object: a list that knows what it has open can patch that row
    /// rather than reload for it.
    static func perform<M: GraphQLMutation>(
        _ client: ApolloClient,
        concerning change: DataChange? = nil,
        mutation: M,
        requestTimeout: TimeInterval? = nil,
        changesLibrary: Bool = true
    ) async throws -> M.Data
    where M.ResponseFormat == SingleResponseFormat {
        let response = try await calledOffWhenCancelled {
            try await client.perform(
                mutation: mutation,
                requestConfiguration: requestTimeout.map { RequestConfiguration(requestTimeout: $0) }
            )
        }
        let data = try unwrap(response)
        // The write landed: every list and the dashboard are told, once, here,
        // rather than by each screen remembering to say so.
        guard changesLibrary else { return data }
        await MainActor.run {
            NotificationCenter.default.post(name: .shioriDataDidChange, object: change)
        }
        return data
    }

    /// A request whose task was cancelled — the reader left the screen that
    /// asked — fails as a cancellation, whatever Apollo made of it.
    ///
    /// Apollo 2.2 nests one stream per stage, each fed by its own task. Cancelling
    /// the caller cancels them all at once, and now and then an inner stage, seeing
    /// its source end empty, reports `noResults` before the outer stream has closed
    /// on the cancellation: about one cancelled request in a thousand. Nothing
    /// came back because nothing was waited for; in a task still running,
    /// `noResults` stays the failure it is.
    private static func calledOffWhenCancelled<Response>(
        _ request: () async throws -> Response
    ) async throws -> Response {
        do {
            return try await request()
        } catch ApolloClient.Error.noResults where Task.isCancelled {
            throw CancellationError()
        }
    }

    /// Turn a `GraphQLResponse` into its `Data`, surfacing GraphQL errors and
    /// missing data as `APIError`.
    private static func unwrap<O: GraphQLOperation>(_ response: GraphQLResponse<O>) throws -> O.Data {
        if let errors = response.errors, !errors.isEmpty {
            // The server names what went wrong in `extensions.code`. Screens that
            // react to a specific outcome (a spent scan allowance opening the
            // paywall) match on the code; everything else falls back to the
            // message, as before.
            if let code = errors.compactMap({ $0.extensions?["code"] as? String }).first {
                throw APIError.domain(code: code, messages: errors.compactMap(\.message))
            }
            throw APIError.graphQL(messages: errors.compactMap(\.message))
        }
        guard let data = response.data else {
            throw APIError.invalidResponse
        }
        return data
    }

    /// The server answered, with a field in error. An operation composed of
    /// several sections loses them all with that one, so its caller asks each
    /// alone: the one that fails keeps what it last showed, and the others are
    /// still brought up to date. A network failure is not one: asking again
    /// section by section would only fail as many times.
    static func answeredWithErrors(_ error: Error) -> Bool {
        switch error as? APIError {
        case .graphQL?, .domain?: true
        default: false
        }
    }

    // Configured once and never mutated after; ISO8601DateFormatter is thread-safe for formatting and parsing.
    private nonisolated(unsafe) static let iso8601WithFraction: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }()

    // Configured once and never mutated after; ISO8601DateFormatter is thread-safe for parsing.
    private nonisolated(unsafe) static let iso8601WithoutFraction: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime]
        return formatter
    }()

    /// Decode an ISO-8601 date string from a GraphQL DateTime scalar.
    static func parseISO8601(_ string: String) -> Date? {
        iso8601WithFraction.date(from: string) ?? iso8601WithoutFraction.date(from: string)
    }

    /// Encode a date for a GraphQL DateTime scalar, as the server writes them.
    static func iso8601(_ date: Date) -> String {
        iso8601WithFraction.string(from: date)
    }

    /// Wrap an optional Swift value into the GraphQLNullable form expected by
    /// generated operation initializers (`.some(...)` vs `.none`).
    static func graphQLNullable<T>(_ value: T?) -> GraphQLNullable<T> {
        value.map { .some($0) } ?? .none
    }

    /// String overload: an empty/blank optional string is treated as absent
    /// (`.none`), never sent as `""`. Many server fields are branded types that
    /// require at least one character (PlaceName, Region, Domain, …), so sending
    /// `""` is rejected as BAD_USER_INPUT.
    static func graphQLNullable(_ value: String?) -> GraphQLNullable<String> {
        guard let value, !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        else { return .none }
        return .some(value)
    }
}

enum APIError: LocalizedError {
    case invalidResponse
    case httpError(Int)
    case graphQL(messages: [String])
    /// A refusal the server named, e.g. `QUOTA_EXHAUSTED`. Carries the code so a
    /// screen can act on it rather than only show its message.
    case domain(code: String, messages: [String])

    /// The code the server named, when it named one.
    var domainCode: String? {
        if case .domain(let code, _) = self { return code }
        return nil
    }

    /// A refusal the subscription answers: the allowance used up (`QUOTA_EXHAUSTED`), or a
    /// paid call refused for want of Premium (`PREMIUM_REQUIRED`). Screens offer the
    /// subscription for both rather than showing an error.
    var opensSubscription: Bool {
        domainCode == "QUOTA_EXHAUSTED" || domainCode == "PREMIUM_REQUIRED"
    }

    var errorDescription: String? {
        switch self {
        case .invalidResponse:
            return String(localized: "Réponse invalide du serveur")
        case .httpError(let code):
            return String(localized: "Erreur serveur (\(code))")
        // The server's AI credit is spent: nothing about the reader's book, and
        // the same words on every screen that asks the model.
        case .domain(let code, _) where code == "AI_UNAVAILABLE":
            return String(localized: "L'IA de Boukin est momentanément indisponible. Rien n'a été décompté ; réessayez dans un moment.")
        // A paid call refused for want of Premium: the server's words are English, the
        // reader's are said here.
        case .domain(let code, _) where code == "PREMIUM_REQUIRED":
            return String(localized: "Cette fonction demande un abonnement Boukin en cours.")
        case .graphQL(let messages), .domain(_, let messages):
            return messages.joined(separator: " — ")
        }
    }
}
