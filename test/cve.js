var test = require('tape');
var expand = require('..');
var fs = require('fs');
var performance = require('perf_hooks').performance;

// CVE-2026-14257: `max` caps the number of results but not their length, so
// chaining many brace groups keeps the count under `max` while each result
// grows with the number of groups. Building 100k long results (and the
// intermediate arrays combined along the way) exhausted memory and crashed
// the process with an uncatchable out-of-memory error.
test('total expansion length is bounded', function(t) {
  var str = '{a,b}'.repeat(1500)
  var startTime = performance.now()
  var expanded = expand(str)
  var endTime = performance.now()

  var totalLength = expanded.reduce(function (sum, s) { return sum + s.length; }, 0)
  t.ok(
    totalLength <= 4000000,
    `Expected total length (${totalLength}) to be bounded`,
  )
  t.ok(expanded.length > 0, 'still returns a (truncated) result')
  t.ok(
    expanded.every(s => /^[ab]+$/.test(s)),
    'results are valid expansions',
  )
  t.ok(
    endTime - startTime < 5000,
    `Expected time (${endTime - startTime}ms) to be less than 5000ms`,
  )

  // The bound is a single accumulator, not a per-level limit, so it holds no
  // matter how many brace groups are chained - not `groups * maxLength`.
  for (var groups of [100, 1500, 5000]) {
    var total = expand('{a,b}'.repeat(groups)).reduce(
      function(sum, s) { return sum + s.length; },
      0,
    )
    t.ok(
      total <= 4000000,
      `Expected total length (${total}) to stay bounded at ${groups} groups`,
    )
  }

  t.end();
})

// Expanding the tail iteratively (rather than recursing once per brace group)
// keeps native stack depth constant, so deeply chained input that used to throw
// `RangeError: Maximum call stack size exceeded` around ~2,700 groups now
// returns a bounded result.
test('deep chaining does not overflow the stack', function(t) {
  var str = '{a,b}'.repeat(50000)
  t.doesNotThrow(() => {
    var expanded = expand(str)
    t.ok(expanded.length > 0, 'still returns a (truncated) result')
    t.ok(
      expanded.reduce(function (sum, s) { return sum + s.length; }, 0) <= 4000000,
      'output stays bounded',
    )
  })

  t.end();
})

test('maxLength option bounds output size', function (t) {
  var str = '{a,b}'.repeat(1500)
  var expanded = expand(str, { maxLength: 100000 })
  var totalLength = expanded.reduce(function (sum, s) { return sum + s.length; }, 0)
  t.ok(
    totalLength <= 100000,
    `Expected total length (${totalLength}) to respect maxLength`,
  )

  // The `${...}` literal branch combines its body with the expanded tail and
  // must be bounded the same way.
  var dollar = '${x}' + '{a,b}'.repeat(20)
  var expandedDollar = expand(dollar, { maxLength: 100000 })
  var dollarLength = expandedDollar.reduce(function (sum, s) { return sum + s.length; }, 0)
  t.ok(
    dollarLength <= 100000,
    `Expected total length (${dollarLength}) to respect maxLength`,
  )

  t.end();
})

// The chained groups can also sit inside a comma part or be followed by a
// non-expanding literal tail; both paths must stay bounded by default.
test('nested and literal-tail expansions are bounded', function (t) {
  var chain = '{a,b}'.repeat(1500)
  function totalLength(list) {
    return list.reduce(function (sum, s) { return sum + s.length; }, 0)
  }

  var nested = expand('{x,' + chain + '}')
  t.ok(nested.length > 0, 'nested comma part still returns a result')
  t.equal(nested[0], 'x', 'nested comma part keeps its order')
  t.ok(
    totalLength(nested) <= 4000000,
    `Expected nested total length (${totalLength(nested)}) to be bounded`,
  )

  var literalTail = expand(chain + '{}z')
  t.ok(literalTail.length > 0, 'literal tail still returns a result')
  t.ok(
    literalTail.every(s => /^[ab]+\{\}z$/.test(s)),
    'literal tail is appended to every result',
  )
  t.ok(
    totalLength(literalTail) <= 4000000,
    `Expected literal-tail total length (${totalLength(literalTail)}) to be bounded`,
  )

  t.end();
})
