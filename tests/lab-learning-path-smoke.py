#!/usr/bin/env python3
"""Exercise lab project guidance and account-scoped learner reports.

The caller owns the static server at --base. External editors, authentication,
file listing and AI are fixtures; this never claims to execute a simulator or
grade a learner's experiment. Browser resources are always closed on exit.
"""
import argparse
import json
import pathlib
import sys
import traceback
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--base', required=True)
parser.add_argument('--chromium', default='/usr/bin/chromium')
parser.add_argument('--output', default='/tmp/strobot-lab-learning-path-smoke.json')
args = parser.parse_args()
BASE = args.base.rstrip('/')
STORAGE = 'strobot.original.course.v3'
OWNER_A = 'path-owner-a'
OWNER_B = 'path-owner-b'

LEARNER_FIXTURE = r'''
export const LEARNER_KEYS = ['strobot.original.course.v3'];
export const learnerSync = {
  ownerId: null, status: {status:'synced',message:'Fixture account synchronized'},
  ready() {
    return window.__fixtureGate ||= new Promise(resolve => {
      window.__openWorkspace = owner => {this.ownerId = owner; resolve(owner)};
    });
  },
  hasTabDrafts(){return false}, recordActivity(){return Promise.resolve()},
  sync(){return Promise.resolve(this.status)}
};
window.__fixtureSync = learnerSync;
export function getLearnerStorage() {
  const ownerId = learnerSync.ownerId;
  const key = name => (ownerId ? 'fixture.owner.' + ownerId + '.' : '') + name;
  return {ownerId, getItem:name => localStorage.getItem(key(name)),
    setItem:(name,value) => localStorage.setItem(key(name), value)};
}
'''

FILE_FIXTURE = r'''
export const LAB_ATTACHMENT_LIMITS = {
  fileBytes:26214400, accountBytes:262144000, filesPerLab:50,
  filesPerAccount:500, chunkBytes:1048576
};
export function validateLabAttachment(file){return file}
export class LabFileStore {
  async list(context,{signal}={}) {
    if (signal?.aborted || context.ownerId !== window.__fixtureSync.ownerId)
      throw Object.assign(Error('Fixture owner changed'),{code:'REQUEST_ABORTED'});
    return {files:[],limits:{...LAB_ATTACHMENT_LIMITS},usage:{usedBytes:0,reservedBytes:0}};
  }
}
'''


def require(value, message):
    if not value:
        raise AssertionError(message)


result = {'status': 'running', 'checks': {}, 'live_provider_calls': 0,
          'completion_semantics': 'learner self-report; no simulator execution or grading'}
errors = []
external_requests = set()

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=args.chromium, headless=True,
                                 args=['--no-sandbox', '--disable-dev-shm-usage'])
    context = browser.new_context(viewport={'width': 1440, 'height': 1000})
    page = context.new_page()
    page.set_default_timeout(8000)
    page.on('pageerror', lambda error: errors.append(str(error)))

    def route_request(route):
        request = route.request
        parsed = urlparse(request.url)
        if parsed.path.endswith('/LearnerSyncService.js'):
            route.fulfill(status=200, content_type='text/javascript', body=LEARNER_FIXTURE)
        elif parsed.path.endswith('/LabFileStore.js'):
            route.fulfill(status=200, content_type='text/javascript', body=FILE_FIXTURE)
        elif parsed.netloc == urlparse(BASE).netloc or parsed.scheme in ['data', 'blob']:
            route.continue_()
        elif request.resource_type == 'document':
            # Only the host integration is under test. Never contact an editor.
            external_requests.add(parsed.netloc)
            route.fulfill(status=200, content_type='text/html',
                          body='<html><title>External lab fixture</title><body>Fixture editor</body></html>')
        else:
            external_requests.add(parsed.netloc)
            route.abort()

    context.route('**/*', route_request)

    def open_owner(owner, reload=False):
        if reload:
            page.reload(wait_until='domcontentloaded')
        page.wait_for_function('typeof window.__openWorkspace === "function"')
        page.evaluate('owner => window.__openWorkspace(owner)', owner)
        page.wait_for_function('workspaceReady === true')
        page.locator('#tabBtnLab').click()

    def saved(owner):
        return page.evaluate('(key) => JSON.parse(localStorage.getItem(key) || "{}")',
                             'fixture.owner.' + owner + '.' + STORAGE)

    def route_button(project_id):
        return page.locator('#labLearningPath ol button[data-project-id="' + project_id + '"]')

    def active_project(project_id, lesson_id, platform='wokwi'):
        expect(route_button(project_id)).to_have_attribute('aria-current', 'step')
        require(page.evaluate('lesson().id') == lesson_id, 'Project navigated to the wrong lesson')
        require(page.evaluate('frameKey') == platform, 'Project navigation changed platform')

    def step_controls():
        return page.locator('#labProjectInstructions [data-step-id]')

    def observations():
        return page.locator('#labProjectReview [data-check-id] textarea')

    def check_first_step():
        detail = step_controls().first
        page.locator('#labStepSelect').select_option(detail.get_attribute('data-step-id'))
        detail.locator('input[type=checkbox]').check()

    def expect_empty_progress():
        require(not any(step_controls().locator('input[type=checkbox]').evaluate_all('(nodes)=>nodes.map(node=>node.checked)')),
                'Unexecuted steps were marked as performed')
        require(all(value == '' for value in observations().evaluate_all('(nodes)=>nodes.map(node=>node.value)')),
                'Expected results or another account leaked into observations')
        expect(page.locator('#labProjectReflection')).to_have_value('')
        expect(page.locator('#completeLabProject')).to_be_disabled()
        expect(page.locator('#nextLabProject')).to_be_hidden()

    try:
        page.goto(BASE + '/frontend/public/course.learning.html?course=arduino&lesson=led&view=lab&lab=wokwi',
                  wait_until='domcontentloaded')
        expect(page.locator('#labLearningPath ol button')).to_have_count(5)
        expect(page.locator('#labProjectInstructions')).to_be_visible()
        require(step_controls().count() >= 4, 'Project lacks a detailed sequence of actions')
        require(observations().count() >= 2, 'Project lacks multiple explicit experiment cases')
        expect(step_controls().locator('input[type=checkbox]').first).to_be_disabled()
        expect(page.locator('#completeLabProject')).to_be_disabled()
        result['checks']['public_instructions_visible_before_identity'] = True

        open_owner(OWNER_A)
        active_project('p1', 'led')
        expect_empty_progress()
        expect(step_controls().first).to_be_visible()
        require(step_controls().evaluate_all('(nodes)=>nodes.filter(node=>!node.hidden).length') == 1,
                'Instructions show several steps at once')
        expect(page.locator('.lab-project-setup')).not_to_have_attribute('open', '')
        expect(page.locator('.lab-path-intro')).not_to_have_attribute('open', '')
        page.locator('.lab-project-setup > summary').click()
        expect(page.locator('.lab-project-preparation')).to_be_visible()
        page.locator('.lab-project-setup > summary').click()
        page.locator('#labStepNext').click()
        expect(step_controls().nth(1)).to_be_visible()
        page.locator('#labStepPrevious').click()
        expect(step_controls().first).to_be_visible()
        expect_empty_progress()
        result['checks']['compact_navigation_preserves_content_without_marking_steps'] = True
        check_first_step()
        expect(step_controls().nth(1)).to_be_visible()
        expect(step_controls().first).to_be_hidden()
        expect(page.locator('#completeLabProject')).to_be_disabled()
        for index in range(1, step_controls().count()):
            detail = step_controls().nth(index)
            page.locator('#labStepSelect').select_option(detail.get_attribute('data-step-id'))
            detail.locator('input[type=checkbox]').check()
        expect(page.locator('#completeLabProject')).to_be_disabled()
        require(all(value == '' for value in observations().evaluate_all('(nodes)=>nodes.map(node=>node.value)')),
                'Checking instructions fabricated observations')
        result['checks']['step_checklist_opens_next_without_fabricating_results'] = True

        case_values = []
        for index in range(observations().count()):
            value = 'Bản ghi kiểm thử giao diện: quan sát riêng của ca ' + str(index + 1)
            case_values.append(value)
            observations().nth(index).fill(value)
        page.locator('#labProjectReflection').fill('Ngắn')
        expect(page.locator('#completeLabProject')).to_be_disabled()
        reflection = 'Bản ghi kiểm thử giao diện: đổi một điều kiện và đối chiếu kết quả trước khi kết luận.'
        page.locator('#labProjectReflection').fill(reflection)
        expect(page.locator('#completeLabProject')).to_be_disabled()
        expect(page.locator('#labProjectChecklist')).to_contain_text('Lưu ghi chú')
        native_notes = 'Tệp dự án và kết quả chạy cần được lưu; đây là ghi chú kiểm thử giao diện.'
        page.locator('#labWorkNotes').fill(native_notes)
        page.locator('#labWorkSave').click()
        expect(page.locator('#labWorkStatus')).to_contain_text('Đã đồng bộ')
        expect(page.locator('#completeLabProject')).to_be_enabled()
        page.locator('#completeLabProject').click()
        expect(page.locator('#labProjectStatus')).to_contain_text('tự xác nhận hoàn thành')
        expect(page.locator('#nextLabProject')).to_be_visible()
        expect(route_button('p1')).to_contain_text('Đã tự xác nhận hoàn thành')
        first_saved = saved(OWNER_A)['arduino']['led']
        require(first_saved['labPractice']['wokwi']['completedAt'], 'Completion was not written to the owner scope')
        require(first_saved.get('done') is not True, 'Lab self-report incorrectly completed or graded the parent lesson')
        require(first_saved['labWork']['wokwi']['notes'] == native_notes, 'Native checkpoint was overwritten by progress')
        result['checks']['completion_requires_steps_cases_reflection_and_native_saved_work'] = True
        result['checks']['completion_does_not_grade_parent_lesson'] = True

        page.locator('#nextLabProject').click()
        active_project('p2', 'timing')
        expect_empty_progress()
        expect(page.locator('#labWorkNotes')).to_have_value('')
        check_first_step()
        partial_case = 'Bản ghi riêng của dự án p2 chưa hoàn thành.'
        observations().first.fill(partial_case)
        route_button('p1').click()
        active_project('p1', 'led')
        expect(page.locator('#nextLabProject')).to_be_visible()
        require(all(step_controls().locator('input[type=checkbox]').evaluate_all('(nodes)=>nodes.map(node=>node.checked)')),
                'Revisiting a project lost its performed steps')
        require(observations().evaluate_all('(nodes)=>nodes.map(node=>node.value)') == case_values,
                'Revisiting a project lost its own observations')
        expect(page.locator('#labProjectReflection')).to_have_value(reflection)
        route_button('p2').click()
        active_project('p2', 'timing')
        expect(observations().first).to_have_value(partial_case)
        expect(page.locator('#nextLabProject')).to_be_hidden()
        route_button('p1').click()
        page.locator('#labButtons button[data-lab-key="circuit"]').click()
        active_project('p1', 'led', 'circuit')
        expect_empty_progress()
        check_first_step()
        circuit_case = 'Bản ghi CircuitJS riêng, không thay thế bài Wokwi.'
        observations().first.fill(circuit_case)
        page.locator('#labButtons button[data-lab-key="wokwi"]').click()
        active_project('p1', 'led')
        require(observations().evaluate_all('(nodes)=>nodes.map(node=>node.value)') == case_values,
                'Changing platforms overwrote the original observations')
        expect(page.locator('#nextLabProject')).to_be_visible()
        result['checks']['next_revisit_and_platform_progress_are_separate'] = True

        page.set_viewport_size({'width': 390, 'height': 844})
        page.locator('#labLearningPath').scroll_into_view_if_needed()
        expect(page.locator('#labLearningPath ol button')).to_have_count(5)
        require(page.evaluate('Math.max(document.body.scrollWidth,document.documentElement.scrollWidth) <= innerWidth + 1'),
                'Learning path creates horizontal page overflow on mobile')
        page.screenshot(path='/tmp/strobot-lab-learning-path-mobile.png')
        result['checks']['mobile_path_cards_do_not_overflow_page'] = True
        page.set_viewport_size({'width': 1440, 'height': 1000})

        open_owner(OWNER_A, reload=True)
        page.locator('#labButtons button[data-lab-key="wokwi"]').click()
        active_project('p1', 'led')
        expect(page.locator('#labProjectReflection')).to_have_value(reflection)
        require(observations().evaluate_all('(nodes)=>nodes.map(node=>node.value)') == case_values,
                'Reload did not restore owner progress')
        expect(page.locator('#nextLabProject')).to_be_visible()
        owner_a_snapshot = saved(OWNER_A)
        result['checks']['same_owner_reload_restores_progress'] = True

        open_owner(OWNER_B, reload=True)
        page.locator('#labButtons button[data-lab-key="wokwi"]').click()
        active_project('p1', 'led')
        expect_empty_progress()
        expect(page.locator('#labWorkNotes')).to_have_value('')
        require(saved(OWNER_A) == owner_a_snapshot, 'Opening another account changed the first account')
        observations().first.fill('Private owner B observation must disappear on logout.')
        page.locator('#labWorkNotes').fill('Private owner B native checkpoint.')
        page.locator('#labWorkSave').click()
        owner_b_snapshot = saved(OWNER_B)
        with page.expect_navigation(wait_until='domcontentloaded'):
            page.evaluate('''() => {
                window.__fixtureSync.ownerId = null;
                document.dispatchEvent(new CustomEvent('strobot:learner-scope-changed',
                    {detail:{previousUserId:'path-owner-b',userId:null}}));
            }''')
        open_owner(None)
        page.locator('#labButtons button[data-lab-key="wokwi"]').click()
        expect_empty_progress()
        expect(observations().first).to_be_disabled()
        expect(step_controls().locator('input[type=checkbox]').first).to_be_disabled()
        expect(page.locator('#labWorkSave')).to_be_hidden()
        require('Private owner B' not in page.locator('#labProjectReview').inner_text(), 'Logout retained private learner text')
        require(saved(OWNER_A) == owner_a_snapshot and saved(OWNER_B) == owner_b_snapshot,
                'Logout changed stored progress instead of clearing the visible private scope')
        result['checks']['second_owner_and_logout_clear_private_controls_and_data'] = True

        assignments = page.evaluate('window.STROBOT_COURSE_LABS')
        checked_paths = 0
        for course_id, platforms in assignments.items():
            page.locator('#courseSelect').select_option(course_id)
            page.locator('#tabBtnLab').click()
            for platform in platforms:
                page.locator('#labButtons button[data-lab-key="' + platform + '"]').click()
                expect(page.locator('#labLearningPath ol button')).to_have_count(5)
                require(page.locator('#labLearningPath ol button').evaluate_all('(nodes)=>nodes.map(node=>node.dataset.projectId)')
                        == ['p1', 'p2', 'p3', 'p4', 'p5'], 'Path is not a five-project progression')
                expect_empty_progress()
                checked_paths += 1
        require(checked_paths == 13, 'Not every offered course/platform learning path was rendered')
        result['checks']['all_13_course_platform_paths_render_five_projects'] = True
        require(not errors, 'Uncaught browser errors: ' + repr(errors))
        result['status'] = 'passed'
    except Exception as error:
        result['status'] = 'failed'
        result['error'] = ''.join(traceback.format_exception_only(type(error), error)).strip()
        result['browser_errors'] = errors
        try:
            page.screenshot(path='/tmp/strobot-lab-learning-path-failure.png', full_page=True)
        except Exception:
            pass
    finally:
        result['external_origins_intercepted_or_blocked'] = sorted(external_requests)
        context.close()
        browser.close()

pathlib.Path(args.output).write_text(json.dumps(result, ensure_ascii=False, indent=2))
print(json.dumps(result, ensure_ascii=False, indent=2), flush=True)
sys.exit(0 if result['status'] == 'passed' else 1)
