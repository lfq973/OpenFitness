import XCTest

/// Smoke checks intentionally avoid changing any existing plan or record.
final class LaunchTests: XCTestCase {
    @MainActor
    func testLocalPlansAndLibrary() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launch()
        let controls = app.webViews.buttons
        let plan = controls["计划"].firstMatch
        XCTAssertTrue(plan.waitForExistence(timeout: 30))
        plan.tap()
        let templates = controls["更换模板"].firstMatch
        XCTAssertTrue(templates.waitForExistence(timeout: 6))
        templates.tap()
        let close = controls["关闭"].firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 6))
        close.tap()
        controls["动作"].firstMatch.tap()
        XCTAssertTrue(controls["添加文字动作"].firstMatch.waitForExistence(timeout: 6))
        controls["训练"].firstMatch.tap()
        XCTAssertTrue(controls["日历"].firstMatch.waitForExistence(timeout: 6))
    }
}
